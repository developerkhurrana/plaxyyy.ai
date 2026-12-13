import { NextResponse } from "next/server";
import { adjustCredits } from "@/lib/store";
import { isAdmin } from "@/lib/admin";

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const { principalId, amount, reason } = body ?? {};
  if (typeof principalId !== "string" || typeof amount !== "number" || typeof reason !== "string" || !reason.trim()) {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const entry = adjustCredits(principalId, amount, reason, "admin");
  return NextResponse.json({ entry });
}
