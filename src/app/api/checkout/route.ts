import { NextResponse } from "next/server";
import { createOrder } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import { CREDIT_PACKS } from "@/lib/pricing";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const pack = CREDIT_PACKS.find((p) => p.id === body?.packId);
  if (!pack) return NextResponse.json({ error: "invalid_pack" }, { status: 422 });

  const principal = await requirePrincipal();
  if (principal.kind === "guest") {
    return NextResponse.json({ error: "signin_required" }, { status: 403 });
  }
  const order = createOrder(principal.id, pack.credits, pack.amountInr);
  if (typeof body?.returnJobId === "string") order.returnJobId = body.returnJobId;

  return NextResponse.json({
    orderId: order.id,
    checkoutUrl: `/checkout/pay?order=${order.id}`,
  });
}
