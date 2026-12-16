"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CREDIT_PACKS } from "@/lib/pricing";
import type { Principal } from "@/lib/types";

export default function CheckoutPage() {
  const router = useRouter();
  const [principal, setPrincipal] = useState<Principal | null | undefined>(undefined);

  useEffect(() => {
    fetch("/api/account")
      .then((r) => r.json())
      .then((d) => setPrincipal(d.principal));
  }, []);

  async function start(packId: string) {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    });
    const data = await res.json();
    if (!res.ok) return; // signin_required or invalid_pack — buttons are gated below
    router.push(`${data.checkoutUrl}&returnTo=${encodeURIComponent("/account")}`);
  }

  if (principal === undefined) {
    return <div className="px-4 py-10 text-neutral-400">Loading…</div>;
  }

  if (principal?.kind === "guest") {
    return (
      <div className="max-w-sm mx-auto px-4 py-16 space-y-4 text-center">
        <h1 className="text-xl font-semibold">Sign in to buy credits</h1>
        <p className="text-sm text-neutral-400">
          Purchases need an account so your credits aren&apos;t tied to a browser session you
          could lose.
        </p>
        <Link
          href={`/account?return=${encodeURIComponent("/checkout")}`}
          className="inline-block rounded-lg bg-pink-500 hover:bg-pink-400 text-neutral-950 font-semibold px-4 py-2"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <h1 className="text-xl font-semibold">Buy credits</h1>
      <p className="text-sm text-neutral-400">
        Credits never auto-renew. Unsuccessful generations are returned to your balance
        automatically; provider-billed failures outside our control are described in Terms.
      </p>

      <div className="space-y-3">
        {CREDIT_PACKS.map((pack) => (
          <div
            key={pack.id}
            className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 flex items-center justify-between"
          >
            <div>
              <p className="font-semibold">{pack.credits} credits</p>
              <p className="text-xs text-neutral-400">
                ₹{pack.amountInr} · INR · 1 credit = ₹1 · credits do not expire
              </p>
            </div>
            <button
              onClick={() => start(pack.id)}
              className="cursor-pointer rounded-lg bg-pink-500 hover:bg-pink-400 text-neutral-950 font-semibold px-4 py-2 transition-colors duration-150"
            >
              Continue
            </button>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-neutral-500">
        Refunds follow the terms shown at checkout. Payment is processed by a hosted
        payment provider; this prototype simulates that step.
      </p>
    </div>
  );
}
