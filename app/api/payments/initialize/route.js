import { NextResponse } from "next/server";
import { paymentErrorResponse, startPayment } from "@/lib/server/payments";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const reference = typeof body?.reference === "string" ? body.reference : "";
  // items = pay everything, deposit = pay the deposit, balance = pay the rest, shipping = pay the waybill fee
  const purpose = ["items", "deposit", "balance", "shipping"].includes(body?.purpose) ? body.purpose : "items";

  try {
    const { authorizationUrl } = await startPayment(reference, purpose);
    return NextResponse.json({ authorizationUrl });
  } catch (err) {
    return paymentErrorResponse(err);
  }
}