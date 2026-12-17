import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getOrder, settlePaymentEvent } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import { simulatorEnabled } from "@/lib/payments";

// Development stand-in for a processor's hosted page "Pay" button. Disabled in
// production unless PAYMENT_SIMULATOR=1; only the order's owner can settle it.
export async function POST(req: Request) {
  if (!simulatorEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (typeof body?.orderId !== "string") {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const principal = await requirePrincipal();
  const order = await getOrder(body.orderId);
  if (!order || order.principalId !== principal.id || order.provider !== "simulator") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const result = await settlePaymentEvent({
    provider: "simulator",
    eventId: `sim_${randomUUID()}`,
    orderId: order.id,
    status: "paid",
    amountMinor: Math.round(order.amountInr * 100),
    currency: order.currency,
  });
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 422 });
  return NextResponse.json({ ok: true });
}
