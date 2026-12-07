import "server-only";
import { randomInt } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { MAX_LINE_QUANTITY, getDeposit, getMinQty, getOffer, itemAvailabilityType, primaryType } from "@/lib/utils/product";

// No 0/O/1/I so references are easy to read out over the phone
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomPart(length) {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export function generateReference() {
  return `FH-${randomPart(5)}-${randomPart(5)}`;
}

export class OrderError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Builds the order from DATABASE data only. Prices sent by the browser are never used.
// Each line says which option it buys: "stock" or "preorder". A missing value means the product's main option.
// paymentPlan: "full" (pay everything at once) or "part" (a deposit now, the balance later).
// Part payment is only accepted when every item in the order has a deposit set in the admin.
export async function createOrder({ customer, items, paymentPlan = "full" }) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    throw new OrderError("Your cart is empty.", 400);
  }

  const lines = [];
  for (const raw of items) {
    const productId = typeof raw?.productId === "string" ? raw.productId : "";
    const quantity = raw?.quantity;
    if (!/^[\w-]{1,100}$/.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new OrderError("Your cart contains an invalid item. Please remove it and try again.", 400);
    }
    lines.push({
      productId,
      quantity,
      type: raw.purchaseType === "preorder" ? "preorder" : raw.purchaseType === "stock" ? "stock" : null,
      size: typeof raw.size === "string" ? raw.size : "",
      color: typeof raw.color === "string" ? raw.color : "",
    });
  }

  const db = adminDb();
  const ids = [...new Set(lines.map((l) => l.productId))];
  const snaps = await db.getAll(...ids.map((id) => db.collection("products").doc(id)));
  const products = new Map(snaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));

  const issues = new Set();
  const orderItems = [];
  const groups = new Map(); // productId|type -> { product, type, total }

  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product || !product.available) {
      issues.add("An item in your cart is no longer available. Please remove it.");
      continue;
    }

    const type = line.type || primaryType(product);
    const offer = getOffer(product, type);
    if (!offer.enabled || offer.price == null) {
      issues.add(`${product.name} is no longer available ${type === "preorder" ? "for pre-order" : "in stock"}. Please remove it.`);
      continue;
    }

    const sizes = Array.isArray(product.sizes) ? product.sizes : [];
    const colors = Array.isArray(product.colors) ? product.colors : [];

    if (sizes.length > 0 && !sizes.includes(line.size)) {
      issues.add(`Please choose a valid size for ${product.name}.`);
      continue;
    }
    if (colors.length > 0 && !colors.includes(line.color)) {
      issues.add(`Please choose a valid color for ${product.name}.`);
      continue;
    }

    const key = `${line.productId}|${type}`;
    const group = groups.get(key) || { product, type, total: 0 };
    group.total += line.quantity;
    groups.set(key, group);

    orderItems.push({
      productId: line.productId,
      name: product.name,
      price: offer.price,
      priceUsd: offer.priceUsd ?? null,
      purchaseType: type,
      availabilityType: itemAvailabilityType(type),
      quantity: line.quantity,
      size: sizes.length > 0 ? line.size : "",
      color: colors.length > 0 ? line.color : "",
      image: product.image || "",
      lineTotal: offer.price * line.quantity,
      // The deposit is saved with the order, so a later price or deposit change never affects it
      deposit: getDeposit(product, type),
      lineDeposit: getDeposit(product, type) == null ? null : getDeposit(product, type) * line.quantity,
    });
  }

  // Quantity rules per product and option (all sizes and colors together)
  for (const { product, type, total } of groups.values()) {
    const offer = getOffer(product, type);
    const label = type === "preorder" ? " (pre-order)" : "";

    const minQty = getMinQty(product);
    if (total < minQty) issues.add(`${product.name}${label}: the minimum order is ${minQty}.`);

    if (total > MAX_LINE_QUANTITY) {
      issues.add(`${product.name}${label}: for more than ${MAX_LINE_QUANTITY} units, please use Bulk Procurement.`);
    }

    // null means no limit (pre-orders only)
    if (offer.quantity == null) continue;
    if (offer.quantity <= 0) {
      issues.add(type === "preorder" ? `Pre-orders for ${product.name} are full.` : `${product.name} is out of stock.`);
    } else if (total > offer.quantity) {
      issues.add(`Only ${offer.quantity} of ${product.name}${label} available.`);
    }
  }

  if (issues.size > 0) {
    throw new OrderError("Some items in your cart need attention.", 409, { issues: [...issues] });
  }

  const subtotal = orderItems.reduce((sum, i) => sum + i.lineTotal, 0);

  // Work out the deposit. The plan is only "part" when it was asked for AND every line can be part-paid.
  let plan = "full";
  let depositTotal = null;
  if (paymentPlan === "part") {
    if (orderItems.some((i) => i.lineDeposit == null)) {
      throw new OrderError("Part payment isn't available for everything in your cart. Please pay in full.", 409, {
        issues: [...new Set(orderItems.filter((i) => i.lineDeposit == null).map((i) => `${i.name} can't be part-paid.`))],
      });
    }
    depositTotal = orderItems.reduce((sum, i) => sum + i.lineDeposit, 0);
    if (depositTotal <= 0 || depositTotal >= subtotal) {
      throw new OrderError("Part payment isn't available for this order. Please pay in full.", 409);
    }
    plan = "part";
  }

  const now = Timestamp.now();

  const base = {
    customer,
    items: orderItems,
    subtotal,
    paymentPlan: plan,
    depositTotal,
    amountPaid: 0,
    deliveryFee: null,
    deliveryFeeStatus: "to_be_confirmed",
    paymentStatus: "pending",
    fulfillmentStatus: "pending",
    stockDeducted: false,
    paidAt: null,
    createdAt: now,
    updatedAt: now,
  };

  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = generateReference();
    try {
      // create() fails if the reference already exists, so an order is never overwritten
      await db.collection("orders").doc(reference).create({ reference, ...base });
      return { reference };
    } catch (err) {
      if (err.code === 6 || /ALREADY_EXISTS/.test(String(err.message))) continue;
      throw err;
    }
  }
  throw new Error("Could not generate a unique order reference.");
}

function serialize(data) {
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    out[key] = value && typeof value.toMillis === "function" ? value.toMillis() : value;
  }
  return out;
}

export async function getOrderByReference(reference) {
  if (!/^FH-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(reference || "")) return null;
  const doc = await adminDb().collection("orders").doc(reference).get();
  if (!doc.exists) return null;
  return serialize(doc.data());
}