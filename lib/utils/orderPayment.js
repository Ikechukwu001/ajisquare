// Helpers for part payment (a deposit now, the balance later).
// Safe to use in the browser and on the server.

// "full": the customer pays everything at once. "part": a deposit first, the balance later.
export const isPartPlan = (order) => order?.paymentPlan === "part";

// Naira paid toward the items so far. Orders paid before part payment existed have no
// amountPaid, so a fully paid one counts as paid in full.
export function amountPaidOf(order) {
  if (typeof order?.amountPaid === "number") return order.amountPaid;
  return order?.paymentStatus === "success" ? Number(order.subtotal) || 0 : 0;
}

// Naira still to pay for the items
export const balanceDueOf = (order) => Math.max(0, (Number(order?.subtotal) || 0) - amountPaidOf(order));

// The customer has paid at least the deposit (or the whole amount)
export const hasPaidSomething = (order) => order?.paymentStatus === "success" || order?.paymentStatus === "partial";

// The deposit for a whole cart or order: every line needs a deposit, otherwise part payment isn't offered.
// Lines look like { deposit, quantity }. Returns null when part payment isn't available.
export function depositTotalOf(lines = []) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  let total = 0;
  for (const line of lines) {
    const deposit = Number(line?.deposit);
    const quantity = Number(line?.quantity);
    if (!Number.isFinite(deposit) || deposit <= 0 || !Number.isFinite(quantity) || quantity < 1) return null;
    total += deposit * quantity;
  }
  return total;
}
