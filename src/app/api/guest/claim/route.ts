import { NextResponse } from "next/server";
import { claimGuest } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = body?.email;
  if (typeof email !== "string" || !email.includes("@")) {
    return NextResponse.json({ error: "invalid_email" }, { status: 422 });
  }
  const principal = await requirePrincipal();
  const claimed = await claimGuest(principal.id, email);
  return NextResponse.json({ principal: claimed });
}
