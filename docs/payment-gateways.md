# Payment options

Set `PAYMENT_GATEWAY` in `.env.local`, then restart the site:

- `manual`: bank transfer. Fill in `bankTransfer` in `lib/config/site.js`. Customers pay into your account and you press
  "Confirm money received" on the order in the admin.
- `paystack` (default): card and bank payments through Paystack. Needs `PAYSTACK_SECRET_KEY`, and the webhook URL
  `https://YOUR-SITE/api/payments/webhook` set in the Paystack dashboard.

Switching back and forth is safe. Orders paid either way stay valid.
