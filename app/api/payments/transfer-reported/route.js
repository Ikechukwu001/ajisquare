import { NextResponse } from "next/server";
import { reportTransferPaid } from "@/lib/server/transfers";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    await reportTransferPaid(
      typeof body?.reference === "string" ? body.reference : "",
      typeof body?.paymentReference === "string" ? body.paymentReference : "",
      typeof body?.senderName === "string" ? body.senderName : ""
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err.status === 409 ? err.message : "Something went wrong. Please try again." }, { status: err.status || 500 });
  }
}
