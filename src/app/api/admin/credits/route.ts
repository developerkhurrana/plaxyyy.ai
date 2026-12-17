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
  const entry = await adjustCredits(principalId, amount, reason, session.email);
  if ("error" in entry) {
    return NextResponse.json({ error: entry.error }, { status: entry.error === "not_found" ? 404 : 422 });
  }
  return NextResponse.json({ entry });
}
