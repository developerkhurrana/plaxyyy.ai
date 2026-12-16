import { NextResponse } from "next/server";
import { signInAdmin } from "@/lib/admin";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { email, password } = body ?? {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }

  const result = await signInAdmin(email, password);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }
  return NextResponse.json({ ok: true, email: result.email, role: result.role });
}
