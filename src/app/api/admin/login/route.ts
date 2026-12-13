import { NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_PASSCODE } from "@/lib/admin";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body?.passcode !== ADMIN_PASSCODE) {
    return NextResponse.json({ error: "invalid_passcode" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return res;
}
