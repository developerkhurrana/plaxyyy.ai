import { NextResponse } from "next/server";
import { AGE_COOKIE } from "@/lib/session";

export async function POST(req: Request) {
  const form = await req.formData();
  const next = typeof form.get("next") === "string" ? String(form.get("next")) : "/explore";
  const safeNext = next.startsWith("/") ? next : "/explore";

  const url = new URL(safeNext, req.url);
  const res = NextResponse.redirect(url, { status: 303 });
  res.cookies.set(AGE_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}
