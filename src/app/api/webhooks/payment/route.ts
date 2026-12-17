import { NextResponse } from "next/server";
import { settlePaymentEvent } from "@/lib/store";
import { getPaymentProvider } from "@/lib/payments";

// Processor callback. Authenticity is checked by the provider adapter; the
// store then matches amount/currency to the order and grants credits once.
export async function POST(req: Request) {
  const provider = getPaymentProvider();
  if (!provider) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const event = await provider.verifyWebhook(req);
  if (!event) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });

  const result = await settlePaymentEvent({ provider: provider.id, ...event });
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 422 });
  return NextResponse.json({ ok: true });
}
