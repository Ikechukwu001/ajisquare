// Questions shown on the homepage. Edit the wording freely.
// "link" is optional and adds a "Read more" link under the answer.
export const faqs = [
  {
    question: "How do I pay for my order?",
    answer:
      "You pay for your items online, in Naira, through Paystack's secure checkout. After you place your order, open it and press Pay. We never see your card details.",
  },
  {
    question: "Why isn't shipping included in the price?",
    answer:
      "Shipping depends on where your order is going and the size and weight of the goods, so it isn't one fixed price. After you order, we confirm your shipping fee with you, and you can pay it online from your order page.",
    link: { href: "/delivery-and-shipping", label: "Delivery and shipping" },
  },
  {
    question: "What does pre-order mean?",
    answer:
      "A pre-order item is sourced for you after you pay. It takes longer than an item we already have in stock, and we'll confirm the expected timing with you once your payment is received.",
  },
  {
    question: "Why can one product have two prices?",
    answer:
      "Some products can be bought in two ways. In stock means it's ready to ship from us. Pre-order means we source it after you pay. Each way has its own price and its own available quantity, and you choose on the product page.",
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