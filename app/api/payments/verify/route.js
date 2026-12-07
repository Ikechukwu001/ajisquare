import { NextResponse } from "next/server";
import { paymentErrorResponse, verifyAndApplyPayment } from "@/lib/server/payments";
import { notifyOrderPaid } from "@/lib/server/notifications";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const reference = typeof body?.reference === "string" ? body.reference : "";

  try {
    const result = await verifyAndApplyPayment(reference);

    // Emails go out once an items payment (full, deposit or balance) is confirmed. A failed email never affects the payment.
    if (result.status === "success" && result.purpose !== "shipping") {
      await notifyOrderPaid(result.orderReference, result.purpose);
    }

    return NextResponse.json({
      status: result.status,
      orderReference: result.orderReference,
      purpose: result.purpose,
    });
  } catch (err) {
    return paymentErrorResponse(err);
  }
}