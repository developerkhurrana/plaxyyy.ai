"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Order } from "@/lib/types";

export function PayView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order");
  const returnTo = searchParams.get("returnTo") ?? "/account";

  const [order, setOrder] = useState<Order | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    fetch(`/api/orders/${orderId}`)
      .then((r) => r.json())
      .then((d) => setOrder(d.order));
  }, [orderId]);

  async function pay() {
    if (!orderId) return;
    setPaying(true);
    await fetch("/api/webhooks/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, eventId: `evt_${crypto.randomUUID()}` }),
    });
    setPaying(false);
    setDone(true);
    setTimeout(() => router.push(returnTo), 900);
  }

  if (!orderId) return <div className="p-6 text-neutral-400">Missing order.</div>;
  if (!order) return <div className="p-6 text-neutral-400">Loading…</div>;

  return (
    <div className="min-h-dvh flex items-center justify-center bg-neutral-950 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900 p-6 space-y-4">
        <p className="text-xs text-neutral-500 uppercase tracking-wide">
          Simulated hosted checkout
        </p>
        <h1 className="text-lg font-semibold">Confirm payment</h1>
        <div className="text-sm text-neutral-300 space-y-1">
          <p>Credits: {order.packCredits}</p>
          <p>Total: ₹{order.amountInr} INR</p>
          <p>Status: {order.status}</p>
        </div>
        {done ? (
          <p className="text-emerald-400 text-sm">Payment confirmed. Returning…</p>
        ) : (
          <button
            onClick={pay}
            disabled={paying || order.status === "paid"}
            className="w-full rounded-lg bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-neutral-950 font-semibold py-2.5"
          >
            {paying ? "Processing…" : `Pay ₹${order.amountInr}`}
          </button>
        )}
        <button onClick={() => router.push(returnTo)} className="w-full text-xs text-neutral-500 underline">
          Cancel and return
        </button>
      </div>
    </div>
  );
}
