import "server-only";
import * as paystack from "@/lib/server/paystack";
import * as manual from "@/lib/server/manual";

// PAYMENT_GATEWAY in .env.local:
//   "manual"   bank transfer: the customer pays into your account and you confirm it in the admin
//   "paystack" (default) card and bank payments through Paystack
const choice = (process.env.PAYMENT_GATEWAY || "paystack").toLowerCase();
export const GATEWAY = choice === "manual" ? "manual" : "paystack";
export const gatewayLabel = GATEWAY === "manual" ? "Bank transfer" : "Paystack";

const active = GATEWAY === "manual" ? manual : paystack;
export const initializeTransaction = active.initializeTransaction;
export const verifyTransaction = active.verifyTransaction;
