import { NextResponse } from "next/server";
import { adjustCredits } from "@/lib/store";
import { requireRole } from "@/lib/admin";

export async function POST(req: Request) {
  // Credit adjustments are audited and admin-only (not support).
  const session = await requireRole("admin");
  if (!session) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const { principalId, amount, reason } = body ?? {};
  if (typeof principalId !== "string" || typeof amount !== "number" || typeof reason !== "string" || !reason.trim()) {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const entry = adjustCredits(principalId, amount, reason, session.email);
  return NextResponse.json({ entry });
}
