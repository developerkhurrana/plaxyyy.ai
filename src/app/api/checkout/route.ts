import { NextResponse } from "next/server";
import { createOrder, setOrderProviderRef } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import { CREDIT_PACKS } from "@/lib/pricing";
import { getPaymentProvider } from "@/lib/payments";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const pack = CREDIT_PACKS.find((p) => p.id === body?.packId);
  if (!pack) return NextResponse.json({ error: "invalid_pack" }, { status: 422 });

  const principal = await requirePrincipal();
  if (principal.kind === "guest") {
    return NextResponse.json({ error: "signin_required" }, { status: 403 });
  }
  const provider = getPaymentProvider();
  if (!provider) return NextResponse.json({ error: "checkout_unavailable" }, { status: 503 });

  const order = await createOrder({
    principalId: principal.id,
    packCredits: pack.credits,
    amountInr: pack.amountInr,
    provider: provider.id,
    returnJobId: typeof body?.returnJobId === "string" ? body.returnJobId : undefined,
  });
  const { providerOrderId, checkoutUrl } = await provider.createCheckout(order);
  await setOrderProviderRef(order.id, providerOrderId);

  return NextResponse.json({ orderId: order.id, checkoutUrl });
}
