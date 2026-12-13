import { NextResponse } from "next/server";
import { getOrder, settlePaymentEvent } from "@/lib/store";

// Simulates an independently-verified processor webhook. A real integration
// would verify the signature and match stored order/amount/currency before
// calling settlePaymentEvent; those checks are elided in this prototype.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { orderId, eventId } = body ?? {};
  if (typeof orderId !== "string" || typeof eventId !== "string") {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const order = getOrder(orderId);
  if (!order) return NextResponse.json({ error: "unknown_order" }, { status: 404 });

  const result = settlePaymentEvent(orderId, eventId);
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 422 });
  return NextResponse.json({ ok: true });
}
