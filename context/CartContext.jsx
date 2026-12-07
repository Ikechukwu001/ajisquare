"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";
import { depositTotalOf } from "@/lib/utils/orderPayment";

const STORAGE_KEY = "fashion-house-cart";
const DEFAULT_MAX = 99;

const CartContext = createContext(null);

const typeOf = (item) => (item.purchaseType === "preorder" ? "preorder" : "stock");

// One cart line = same product + same option (in stock or pre-order) + same size + same color
function makeLineId(item) {
  return [item.productId, typeOf(item), item.size || "", item.color || ""].join("|");
}

// The quantity limit is per product AND per option, across all sizes and colors
function otherLinesTotal(items, productId, type, lineId) {
  return items
    .filter((i) => i.productId === productId && typeOf(i) === type && i.lineId !== lineId)
    .reduce((sum, i) => sum + i.quantity, 0);
}

export function maxQuantityFor(items, line) {
  return Math.max(1, (line.maxStock ?? DEFAULT_MAX) - otherLinesTotal(items, line.productId, typeOf(line), line.lineId));
}

// Minimum order quantity for a line (older saved carts without it default to 1)
export function minQuantityFor(line) {
  return Math.max(1, line.minQty || 1);
}

function isValidItem(i) {
  return (
    i &&
    typeof i.lineId === "string" &&
    typeof i.productId === "string" &&
    typeof i.name === "string" &&
    Number.isFinite(i.price) &&
    Number.isInteger(i.quantity) &&
    i.quantity >= 1
  );
}

// Carts saved before the two-option update get an option and a new line id
function migrate(item) {
  const purchaseType = item.purchaseType || (item.preorder ? "preorder" : "stock");
  const next = { ...item, purchaseType, preorder: purchaseType === "preorder" };
  return { ...next, lineId: makeLineId(next) };
}

function cartReducer(state, action) {
  switch (action.type) {
    case "HYDRATE":
      return action.items.filter(isValidItem).map(migrate);

    case "ADD": {
      const type = action.item.purchaseType === "preorder" ? "preorder" : "stock";
      const item = { ...action.item, purchaseType: type, preorder: type === "preorder" };
      const lineId = makeLineId(item);
      const max = item.maxStock ?? DEFAULT_MAX;
      const minQty = Math.max(1, item.minQty || 1);
      const requested = item.quantity || 1;
      const allowed = max - otherLinesTotal(state, item.productId, type, lineId);
      const existing = state.find((i) => i.lineId === lineId);

      if (existing) {
        if (allowed < 1) return state;
        return state.map((i) =>
          i.lineId === lineId
            ? {
                ...i,
                price: item.price,
                priceUsd: item.priceUsd ?? null,
                deposit: item.deposit ?? null,
                maxStock: max,
                minQty,
                quantity: Math.min(i.quantity + requested, allowed),
              }
            : i
        );
      }

      // A new line must meet the minimum order quantity
      if (allowed < minQty) return state;
      return [
        ...state,
        {
          ...item,
          lineId,
          maxStock: max,
          minQty,
          quantity: Math.min(Math.max(requested, minQty), allowed),
        },
      ];
    }

    case "SET_QTY": {
      const line = state.find((i) => i.lineId === action.lineId);
      if (!line) return state;
      const minQty = minQuantityFor(line);
      const allowed = maxQuantityFor(state, line);
      const next = Math.max(minQty, Math.min(Math.floor(action.quantity) || minQty, allowed));
      return state.map((i) => (i.lineId === action.lineId ? { ...i, quantity: next } : i));
    }

    case "REMOVE":
      return state.filter((i) => i.lineId !== action.lineId);

    // Takes out exactly what was bought. Other items stay, and a partly bought line keeps the rest.
    // An item without an option (remembered before this update) matches any option of that product.
    case "REMOVE_PURCHASED": {
      const remaining = new Map(state.map((l) => [l.lineId, l.quantity]));

      for (const item of action.items || []) {
        let need = Number(item.quantity) || 0;
        if (need <= 0) continue;

        const candidates = state.filter(
          (l) =>
            l.productId === item.productId &&
            (l.size || "") === (item.size || "") &&
            (l.color || "") === (item.color || "") &&
            (!item.purchaseType || typeOf(l) === item.purchaseType)
        );

        for (const line of candidates) {
          if (need <= 0) break;
          const have = remaining.get(line.lineId) || 0;
          const take = Math.min(have, need);
          remaining.set(line.lineId, have - take);
          need -= take;
        }
      }

      return state.flatMap((l) => {
        const left = remaining.get(l.lineId);
        return left > 0 ? [{ ...l, quantity: left }] : [];
      });
    }

    case "CLEAR":
      return [];

    default:
      return state;
  }
}

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(cartReducer, []);
  const [hydrated, setHydrated] = useState(false);

  // Load saved cart once in the browser
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(saved)) dispatch({ type: "HYDRATE", items: saved });
    } catch {
      // ignore corrupted data
    }
    setHydrated(true);
  }, []);

  // Save cart whenever it changes (after the first load)
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // storage full or blocked, cart still works for this session
    }
  }, [items, hydrated]);

  const addItem = useCallback((item) => dispatch({ type: "ADD", item }), []);
  const updateQuantity = useCallback((lineId, quantity) => dispatch({ type: "SET_QTY", lineId, quantity }), []);
  const removeItem = useCallback((lineId) => dispatch({ type: "REMOVE", lineId }), []);
  const removePurchased = useCallback((purchased) => dispatch({ type: "REMOVE_PURCHASED", items: purchased }), []);
  const clearCart = useCallback(() => dispatch({ type: "CLEAR" }), []);

  const value = useMemo(() => {
    const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
    // Display only. The server always recalculates real prices from the database.
    const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    // The deposit for the whole cart, or null when any item can't be part-paid
    const depositTotal = depositTotalOf(items);
    return {
      items,
      hydrated,
      itemCount,
      subtotal,
      depositTotal,
      addItem,
      updateQuantity,
      removeItem,
      removePurchased,
      clearCart,
    };
  }, [items, hydrated, addItem, updateQuantity, removeItem, removePurchased, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}