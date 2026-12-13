import { NextResponse } from "next/server";
import { listLedger } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function GET() {
  const principal = await requirePrincipal();
  const ledger = listLedger(principal.id);
  return NextResponse.json({ principal, ledger });
}
