import { policies } from "@/lib/config/policies";

// Questions shown on the homepage. Edit the wording freely.
// "link" is optional and adds a "Read more" link under the answer.
export const faqs = [
  {
    question: "How do I pay for my order?",
    answer:
      "You pay for your items online, in Naira, through our payment partner's secure checkout. After you place your order, open it and press Pay. We never see your card details.",
  },
  {
    question: "Can I pay part now and the rest later?",
    answer:
      "On products that offer it, yes. At checkout you can choose to pay a fixed deposit now instead of the full price. Your items are reserved once the deposit is paid, and you pay the balance in one payment from your order page. Your waybill fee can only be paid after the balance on your items is paid in full.",
  },
  {
    question: "Is shipping included in the price?",
    answer:
      "Yes. The price of each product already includes shipping, so there is no separate shipping charge at checkout. Once your order arrives in Nigeria, you pay a waybill fee, which covers sending it on to you. We confirm the amount with you, and you pay it online from your order page.",
    link: { href: "/delivery-and-shipping", label: "Delivery and shipping" },
  },
  {
    question: "What does pre-order mean?",
    answer:
      `A pre-order item is sourced for you after you pay. It usually takes ${policies.preorderTime} to arrive in Nigeria. We'll confirm the expected timing with you once your payment is received.`,
  },
  {
    question: "How long does delivery take?",
    answer: `Pre-order items usually take ${policies.preorderTime} to arrive in Nigeria after payment. Items that are readily available are delivered within ${policies.readyLagosTime} within Lagos, and within ${policies.readyOutsideLagosTime} outside Lagos.`,
    link: { href: "/delivery-and-shipping", label: "Delivery and shipping" },
  },
  {
    question: "Do you deliver outside Nigeria?",
    answer: "We currently deliver within Nigeria.",
  },
  {
    question: "How do I track my order?",
    answer:
      "Open My Orders to see your orders and their status. On a different phone or browser, use \"Find an order\" with your order reference and the phone number you used at checkout.",
    link: { href: "/orders", label: "My Orders" },
  },
  {
    question: "Can I buy in large quantities?",
    answer:
      "Yes. Use Bulk Procurement to send us your request. We'll reply with an individual quotation. You pay the full procurement amount before procurement begins, and shipping is quoted and paid separately.",
    link: { href: "/bulk-procurement", label: "Bulk procurement" },
  },
  {
    question: "Why do I see prices in dollars?",
    answer:
      "Some prices also show a US Dollar amount for reference. You always pay in Naira.",
  },
  {
    question: "What if there is a problem with my order?",
    answer:
      "Contact us as soon as possible with your order reference and clear photos, and we'll sort it out.",
    link: { href: "/returns-and-refunds", label: "Returns and refunds" },
  },
];