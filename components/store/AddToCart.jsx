"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { formatNaira, formatUsd } from "@/lib/utils/format";
import {
  STOCK_ENABLED,
  getDeposit,
  getMinQty,
  getOffer,
  maxQtyFor,
  offerAvailability,
  orderableTypes,
  primaryType,
} from "@/lib/utils/product";

const TYPE_LABEL = { stock: "In stock", preorder: "Pre-order" };
const STATUS_COLOR = { in: "text-green-700", low: "text-accent", preorder: "text-accent", out: "text-red-600" };

export default function AddToCart({ product }) {
  const { items, addItem } = useCart();

  const sizes = product.sizes || [];
  const colors = product.colors || [];
  const minQty = getMinQty(product);

  const enabledTypes = ["stock", "preorder"].filter((t) => getOffer(product, t).enabled && getOffer(product, t).price != null);
  const orderable = orderableTypes(product);

  const [type, setType] = useState(orderable[0] || primaryType(product));
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [quantity, setQuantity] = useState(minQty);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(false);

  const offer = getOffer(product, type);
  const maxQty = maxQtyFor(product, type);
  const deposit = getDeposit(product, type);

  // The limit applies to this option across every size and color already in the cart
  const inCart = items
    .filter((i) => i.productId === product.id && (i.purchaseType || "stock") === type)
    .reduce((sum, i) => sum + i.quantity, 0);
  const remaining = Math.max(0, maxQty - inCart);

  // The minimum order applies when starting a new line. Adding more to an existing line has no minimum.
  const lineExists = items.some(
    (i) =>
      i.productId === product.id &&
      (i.purchaseType || "stock") === type &&
      (i.size || "") === size &&
      (i.color || "") === color
  );
  const minToAdd = lineExists ? 1 : minQty;
  const canAdd = remaining >= minToAdd;
  const qty = Math.min(Math.max(quantity, minToAdd), Math.max(remaining, minToAdd));

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 3000);
    return () => clearTimeout(t);
  }, [added]);

  if (orderable.length === 0) {
    return (
      <div className="mt-8 space-y-4">
        {enabledTypes.map((t) => {
          const a = offerAvailability(product, t);
          return (
            <p key={t} className="text-sm text-muted">
              {TYPE_LABEL[t]}: <span className={STATUS_COLOR[a.key]}>{a.label || "Unavailable"}</span>
            </p>
          );
        })}
        <button
          type="button"
          disabled
          className="w-full cursor-not-allowed bg-border py-3.5 text-sm uppercase tracking-wider text-muted"
        >
          {STOCK_ENABLED ? "Out of stock" : "Pre-orders full"}
        </button>
      </div>
    );
  }

  function chooseType(next) {
    setType(next);
    setQuantity(minQty);
    setError("");
    setAdded(false);
  }

  function handleAdd() {
    if (sizes.length && !size) return setError("Please select a size.");
    if (colors.length && !color) return setError("Please select a color.");
    if (!canAdd) return;

    addItem({
      productId: product.id,
      name: product.name,
      purchaseType: type,
      price: offer.price,
      priceUsd: offer.priceUsd ?? null,
      deposit,
      image: product.image || "",
      size,
      color,
      quantity: qty,
      maxStock: maxQty,
      minQty,
      preorder: type === "preorder",
    });
    setError("");
    setAdded(true);
    setQuantity(minQty);
  }

  const optionClass = (active) =>
    `min-w-12 border px-4 py-2 text-sm transition-colors ${
      active ? "border-foreground bg-foreground text-white" : "border-border hover:border-foreground"
    }`;

  return (
    <div className="mt-8 space-y-6">
      {/* How to buy */}
      <div>
        <p className="mb-2 text-sm font-medium">{enabledTypes.length > 1 ? "Choose how to buy" : "Buy"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {enabledTypes.map((t) => {
            const o = getOffer(product, t);
            const a = offerAvailability(product, t);
            const available = orderable.includes(t);
            const selected = type === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!available || enabledTypes.length === 1}
                onClick={() => chooseType(t)}
                className={`border p-4 text-left transition-colors ${
                  selected ? "border-foreground bg-white" : "border-border hover:border-foreground"
                } ${!available ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{TYPE_LABEL[t]}</span>
                  {selected && enabledTypes.length > 1 && <Check size={16} />}
                </span>
                <span className="mt-1 block text-lg">{formatNaira(o.price)}</span>
                {o.priceUsd != null && <span className="block text-xs text-muted">{formatUsd(o.priceUsd)} (reference)</span>}
                {getDeposit(product, t) != null && (
                  <span className="mt-1 block text-xs text-muted">
                    Or pay a {formatNaira(getDeposit(product, t))} deposit now
                  </span>
                )}
                <span className={`mt-1 block text-xs font-medium ${STATUS_COLOR[a.key]}`}>{a.label}</span>
              </button>
            );
          })}
        </div>
        {type === "preorder" && (
          <p className="mt-3 border border-border bg-white p-3 text-xs text-muted">
            Pre-order items are sourced after you pay. We'll confirm the expected timing with you.
          </p>
        )}
        {type === "preorder" && deposit != null && (
          <p className="mt-3 border border-border bg-white p-3 text-xs text-muted">
            <strong className="text-foreground">Part payment available:</strong> pay {formatNaira(deposit)} per item now
            and the balance of {formatNaira(offer.price - deposit)} later from your order page. Or pay the full{" "}
            {formatNaira(offer.price)} at once. You choose at checkout.
          </p>
        )}
      </div>

      {sizes.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Size</p>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={size === s}
                onClick={() => { setSize(s); setError(""); }}
                className={optionClass(size === s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {colors.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Color</p>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={color === c}
                onClick={() => { setColor(c); setError(""); }}
                className={optionClass(color === c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {canAdd ? (
        <div>
          <p className="mb-2 text-sm font-medium">Quantity</p>
          <div className="inline-flex items-center border border-border">
            <button
              type="button"
              aria-label="Decrease quantity"
              onClick={() => setQuantity(Math.max(minToAdd, qty - 1))}
              disabled={qty <= minToAdd}
              className="p-3 disabled:opacity-40"
            >
              <Minus size={16} />
            </button>
            <span className="w-10 text-center text-sm" aria-live="polite">{qty}</span>
            <button
              type="button"
              aria-label="Increase quantity"
              onClick={() => setQuantity(Math.min(remaining, qty + 1))}
              disabled={qty >= remaining}
              className="p-3 disabled:opacity-40"
            >
              <Plus size={16} />
            </button>
          </div>
          {minQty > 1 && <p className="mt-2 text-xs text-muted">Minimum order: {minQty}</p>}
        </div>
      ) : (
        <p className="text-sm text-muted">
          {remaining <= 0
            ? "You already have the maximum available in your cart."
            : `The minimum order for a new option is ${minToAdd}, but only ${remaining} more can be added.`}{" "}
          <Link href="/cart" className="underline hover:text-accent">View cart</Link>
        </p>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <button
        type="button"
        onClick={handleAdd}
        disabled={!canAdd}
        className="w-full bg-foreground py-3.5 text-sm uppercase tracking-wider text-white transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        {type === "preorder" ? "Pre-order now" : "Add to cart"}
      </button>

      {added && (
        <p role="status" className="flex items-center gap-2 text-sm text-green-700">
          <Check size={16} /> Added to cart.{" "}
          <Link href="/cart" className="underline">View cart</Link>
        </p>
      )}
    </div>
  );
}