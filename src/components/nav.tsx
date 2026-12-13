"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/explore", label: "Explore", icon: "🧭" },
  { href: "/studio", label: "Studio", icon: "✨" },
  { href: "/activity", label: "Activity", icon: "⏳" },
  { href: "/collection", label: "Collection", icon: "🗂️" },
  { href: "/account", label: "Account", icon: "👤" },
];

const HIDE_ON = ["/", "/checkout/pay"];

export function Nav() {
  const pathname = usePathname();
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (HIDE_ON.includes(pathname)) return;
    let cancelled = false;
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setBalance(data.principal.balance);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (HIDE_ON.includes(pathname)) return null;

  return (
    <>
      <header className="hidden md:flex items-center justify-between border-b border-neutral-800 px-6 py-3 sticky top-0 z-40 bg-neutral-950/90 backdrop-blur">
        <Link href="/explore" className="font-semibold tracking-tight text-lg text-pink-400">
          Muse Studio
        </Link>
        <nav className="flex items-center gap-1" aria-label="Primary">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`px-3 py-2 rounded-md text-sm transition-colors ${
                pathname.startsWith(l.href)
                  ? "bg-neutral-800 text-white"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-900"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <CreditBadge balance={balance} />
      </header>

      <div className="md:hidden sticky top-0 z-40 flex items-center justify-between px-4 py-3 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur">
        <Link href="/explore" className="font-semibold text-pink-400">
          Muse Studio
        </Link>
        <CreditBadge balance={balance} />
      </div>

      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-neutral-800 bg-neutral-950/95 backdrop-blur flex justify-around py-2"
      >
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] rounded-md ${
              pathname.startsWith(l.href) ? "text-pink-400" : "text-neutral-400"
            }`}
          >
            <span aria-hidden className="text-lg leading-none">
              {l.icon}
            </span>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

function CreditBadge({ balance }: { balance: number | null }) {
  return (
    <Link
      href="/account"
      className="text-xs font-medium px-2.5 py-1 rounded-full bg-neutral-800 text-neutral-200 border border-neutral-700"
    >
      {balance === null ? "…" : `${balance} credits`}
    </Link>
  );
}
