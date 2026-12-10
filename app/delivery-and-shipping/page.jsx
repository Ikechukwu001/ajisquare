import Link from "next/link";
import { PolicyContact, PolicyPage, PolicySection } from "@/components/policy/PolicyPage";
import { policies } from "@/lib/config/policies";

export const metadata = { title: "Delivery and Shipping" };

export default function DeliveryAndShippingPage() {
  const { procurementTimeframe } = policies;

  return (
    <PolicyPage
      title="Delivery and shipping"
      intro="How your order gets from our suppliers to you, and what the waybill fee is."
    >
      <PolicySection title="How long delivery takes">
        <ul>
          <li>
            <strong>Pre-order items:</strong> {policies.preorderTime} to arrive in Nigeria after payment.
          </li>
          <li>
            <strong>Readily available items within Lagos:</strong> {policies.readyLagosTime}.
          </li>
          <li>
            <strong>Readily available items outside Lagos:</strong> {policies.readyOutsideLagosTime}.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Shipping is included in the price">
        <p>
          The price you see on each product already includes shipping, so there is no separate shipping charge when you
          check out. Once your order arrives in Nigeria, you pay a waybill fee to have it sent on to you.
        </p>
        <ul>
          <li>
            Pay for your items from your order page, through our secure payment partner. Where a product offers part payment, you can pay a
            deposit first and the balance later.
          </li>
          <li>We confirm your order and begin procurement.</li>
          <li>Your order is shipped to Nigeria.</li>
          <li>When it arrives, we confirm your waybill fee and contact you on the phone number you gave at checkout.</li>
          <li>
            Your waybill fee appears on your order page, where you can pay it online in Naira. It can only be paid
            once your items are paid in full, so if you paid a deposit, pay the balance first.
          </li>
          <li>We send your order on to you once the waybill fee has been paid, and keep you updated.</li>
        </ul>
      </PolicySection>

      <PolicySection title="How your waybill fee is worked out">
        <p>
          The waybill fee is the cost of sending your goods on from where they arrive in Nigeria to your location. It
          depends on where your goods are going, how big and heavy they are, and how they are sent. That is why it is
          not a single fixed price. Sometimes there is no waybill fee, and if so we'll tell you.
        </p>
      </PolicySection>

      <PolicySection title="Delivery area and timing">
        <p>We currently deliver within Nigeria. Please give a complete, correct address and a working phone number.</p>
        <p>These are estimates. We'll confirm the timing for your order when we contact you.</p>
      </PolicySection>

      <PolicySection title="Pre-orders and bulk procurement">
        <p>
          A pre-order product is sourced and shipped for you after payment, so it takes longer than buying
          something we already have. Bulk procurement orders work the same way, except that their shipping is quoted
          and paid separately.
        </p>
        {procurementTimeframe ? (
          <p>{procurementTimeframe}</p>
        ) : (
          <p>We'll confirm the expected timing with you once your payment is received.</p>
        )}
      </PolicySection>

      <PolicySection title="Following your order">
        <p>
          Open <Link href="/orders">My Orders</Link> to see the status of your order. On a different phone or
          browser, use "Find an order" with your order reference and the phone number you used at checkout.
        </p>
      </PolicySection>

      <PolicySection title="Questions about delivery">
        <PolicyContact />
      </PolicySection>
    </PolicyPage>
  );
}