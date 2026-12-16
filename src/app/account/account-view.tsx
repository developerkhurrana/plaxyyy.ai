"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { LedgerEntry, Principal } from "@/lib/types";

export function AccountView() {
  return (
    <Suspense fallback={<div className="px-4 py-10 text-neutral-400">Loading…</div>}>
      <AccountInner />
    </Suspense>
  );
}

function AccountInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = searchParams.get("return");

  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [email, setEmail] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  async function load() {
    const res = await fetch("/api/account");
    const data = await res.json();
    setPrincipal(data.principal);
    setLedger(data.ledger);
  }

  useEffect(() => {
    load();
  }, []);

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    setClaiming(true);
    await fetch("/api/guest/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    setClaiming(false);
    await load();
    if (returnTo) router.push(returnTo);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify({ principal, ledger }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "account-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!principal) return <div className="px-4 py-10 text-neutral-400">Loading…</div>;

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-6">
      <h1 className="text-xl font-semibold">Account</h1>

      <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-1">
        <p className="text-xs text-neutral-400">Balance</p>
        <p className="text-2xl font-semibold">{principal.balance} credits</p>
        <p className="text-xs text-neutral-500">
          {principal.kind === "guest"
            ? "Guest session — claim it to keep your results and make purchases."
            : `Signed in as ${principal.email}`}
        </p>
        {principal.trialAvailable && (
          <p className="text-xs text-emerald-400">Free image trial available</p>
        )}
      </section>

      {principal.kind === "guest" && (
        <form onSubmit={claim} className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-3">
          <p className="text-sm font-medium">Claim this guest session</p>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-lg bg-neutral-950 border border-neutral-700 p-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={claiming}
            className="w-full rounded-lg bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-neutral-950 font-semibold py-2.5"
          >
            {claiming ? "Signing in…" : "Sign in / claim session"}
          </button>
          <p className="text-[11px] text-neutral-500">
            Prototype sign-in: no password or verification email is sent.
          </p>
        </form>
      )}

      <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Transaction history</p>
          <button onClick={exportData} className="text-xs underline text-neutral-300">
            Export
          </button>
        </div>
        {ledger.length === 0 ? (
          <p className="text-xs text-neutral-500">No transactions yet.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {ledger.map((entry) => (
              <li key={entry.id} className="flex justify-between gap-4 border-b border-neutral-800 pb-2">
                <span className="text-neutral-400">{entry.reason}</span>
                <span className={entry.amount >= 0 ? "text-emerald-400" : "text-neutral-300"}>
                  {entry.amount >= 0 ? "+" : ""}
                  {entry.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {principal.kind !== "guest" && (
        <section className="rounded-xl border border-red-900/50 bg-red-950/20 p-4 space-y-2">
          <p className="text-sm font-medium text-red-300">Delete account</p>
          <p className="text-xs text-neutral-400">
            Prototype only — this does not actually erase anything server-side yet.
          </p>
          {deleteConfirm ? (
            <button className="text-xs underline text-red-300" onClick={() => setDeleteConfirm(false)}>
              Confirm deletion (disabled in this prototype)
            </button>
          ) : (
            <button className="text-xs underline text-red-300" onClick={() => setDeleteConfirm(true)}>
              Request account deletion
            </button>
          )}
        </section>
      )}
    </div>
  );
}
