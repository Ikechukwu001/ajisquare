import { NextResponse } from "next/server";
import { expireTransferIfDue } from "@/lib/server/transfers";

// The payment page calls this when its timer reaches zero. The server checks the clock itself,
// so nothing happens unless the time really is up.
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const result = await expireTransferIfDue(typeof body?.paymentReference === "string" ? body.paymentReference : "");
    return NextResponse.json(result);
  } catch (err) {
    console.error("Expire transfer failed:", err.message);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
