// Most units of one product a single order line can hold
export const MAX_LINE_QUANTITY = 99;
export const PURCHASE_TYPES = ["stock", "preorder"];

// The owner now sells everything as pre-order (goods ship from China).
// The In stock option stays in the code but is hidden everywhere while this is false.
// Set it to true to bring In stock back.
export const STOCK_ENABLED = false;

function toPrice(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Reads the two possible offers straight from the product, exactly as saved.
// quantity: a number, or null = no limit (only pre-orders can be unlimited)
function readOffers(product) {
  const p = product || {};
  const hasNewFields = "stockEnabled" in p || "preorderEnabled" in p;

  if (!hasNewFields) {
    const legacyPreorder = p.availabilityType === "preorder";
    return {
      stock: {
        enabled: !legacyPreorder,
        price: toPrice(p.price),
        priceUsd: p.priceUsd ?? null,
        quantity: Math.max(0, Number(p.stock) || 0),
      },
      preorder: {
        enabled: legacyPreorder,
        price: toPrice(p.price),
        priceUsd: p.priceUsd ?? null,
        quantity: null,
      },
    };
  }

  return {
    stock: {
      enabled: p.stockEnabled !== false,
      price: toPrice(p.price),
      priceUsd: p.priceUsd ?? null,
      quantity: Math.max(0, Number(p.stock) || 0),
    },
    preorder: {
      enabled: p.preorderEnabled === true,
      price: toPrice(p.preorderPrice),
      priceUsd: p.preorderPriceUsd ?? null,
      quantity: p.preorderQty == null ? null : Math.max(0, Number(p.preorderQty) || 0),
    },
  };
}

// Every product has two possible offers. While STOCK_ENABLED is false, In stock is off
// and Pre-order is always on. A product with no pre-order price yet uses its main price.
export function getOffers(product) {
  const offers = readOffers(product);
  if (STOCK_ENABLED) return offers;

  return {
    stock: { ...offers.stock, enabled: false },
    preorder: {
      ...offers.preorder,
      enabled: true,
      price: offers.preorder.price ?? offers.stock.price,
      priceUsd: offers.preorder.priceUsd ?? offers.stock.priceUsd,
    },
  };
}

export const getOffer = (product, type) => getOffers(product)[type === "preorder" ? "preorder" : "stock"];

// The main option: In stock when it is on, otherwise Pre-order
export const primaryType = (product) => (getOffers(product).stock.enabled ? "stock" : "preorder");

// Value stored on order items (older code reads this)
export const itemAvailabilityType = (type) => (type === "preorder" ? "preorder" : "in_stock");

// Which database field holds the quantity for an option
export const poolField = (type) => (type === "preorder" ? "preorderQty" : "stock");

// Part payment: the fixed deposit (₦, per item) a customer can pay now, with the balance paid later.
// It only applies to pre-orders, and only when it is a whole number below the price.
export function getDeposit(product, type = "preorder") {
  if (type !== "preorder") return null;
  const deposit = Number(product?.depositAmount);
  if (!Number.isInteger(deposit) || deposit < 1) return null;
  const price = getOffer(product, "preorder").price;
  return price != null && deposit < price ? deposit : null;
}

// Minimum order quantity. Older products without the field default to 1.
export function getMinQty(product) {
  const n = Number(product?.minOrderQty);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

// Most that can be bought of one option right now
export function maxQtyFor(product, type) {
  const offer = getOffer(product, type);
  if (!offer.enabled || offer.price == null) return 0;
  if (offer.quantity == null) return MAX_LINE_QUANTITY;
  return Math.min(MAX_LINE_QUANTITY, offer.quantity);
}

export const isOfferOrderable = (product, type) => maxQtyFor(product, type) >= getMinQty(product);

export const orderableTypes = (product) => PURCHASE_TYPES.filter((t) => isOfferOrderable(product, t));

// The lowest price a customer could pay (used for sorting the shop)
export function lowestPrice(product) {
  const o = getOffers(product);
  const prices = [o.stock, o.preorder].filter((x) => x.enabled && x.price != null).map((x) => x.price);
  return prices.length ? Math.min(...prices) : Number(product?.price) || 0;
}

// key is one of: in, low, preorder, out, off
export function offerAvailability(product, type) {
  const offer = getOffer(product, type);
  if (!offer.enabled || offer.price == null) return { key: "off", label: "" };

  if (type === "preorder") {
    if (offer.quantity === 0) return { key: "out", label: "Pre-orders full" };
    if (offer.quantity != null && offer.quantity <= 3) return { key: "low", label: `Only ${offer.quantity} pre-order spots left` };
    return { key: "preorder", label: "Pre-order" };
  }

  if (offer.quantity <= 0) return { key: "out", label: "Out of stock" };
  if (offer.quantity <= 3) return { key: "low", label: `Only ${offer.quantity} left` };
  return { key: "in", label: "In stock" };
}

/* ---------- helpers that follow the main option (still used by older code) ---------- */

export const isPreorder = (product) => primaryType(product) === "preorder";
export const getMaxQty = (product) => maxQtyFor(product, primaryType(product));
export const isOrderable = (product) => isOfferOrderable(product, primaryType(product));

export function getAvailability(product) {
  return offerAvailability(product, primaryType(product));
}