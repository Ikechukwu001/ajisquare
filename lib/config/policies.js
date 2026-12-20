// Business decisions used by the policy pages.
// Leave anything blank (or null) that isn't decided yet. The pages then use neutral wording.
// The client should review the finished pages (ideally a lawyer too) before launch.
export const policies = {
  // Update this date whenever you change a policy
  lastUpdated: "8 December 2026",

  // Registered business name, if different from the brand name (shown in Privacy and Terms)
  legalName: "",

  // Registered business address (shown in Privacy and Terms when set)
  registeredAddress: "",

  // Delivery times. Change them here and every page updates.
  preorderTime: "8 to 12 weeks", // pre-order items, to arrive in Nigeria after payment
  readyLagosTime: "24 to 48 hours", // readily available items, within Lagos
  readyOutsideLagosTime: "3 to 5 days", // readily available items, outside Lagos

  deliveryTimeframe:
    "Items that are readily available are delivered within 24 to 48 hours within Lagos, and within 3 to 5 days outside Lagos.",

  procurementTimeframe:
    "Pre-order and bulk procurement items usually arrive in Nigeria within 8 to 12 weeks after payment.",

  // Number of days after delivery that the customer can report a problem, e.g. 7. Use null if not decided.
  returnWindowDays: null,

  // Who pays return shipping when the customer simply changes their mind: "customer", "business", or "" (not decided)
  returnShippingPaidBy: "",
};