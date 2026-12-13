import { NextRequest, NextResponse } from "next/server";

const PRINCIPAL_COOKIE = "pxx_pid";
const AGE_COOKIE = "pxx_age_ok";

const PROTECTED_PAGE_PREFIXES = [
  "/explore",
  "/templates",
  "/studio",
  "/activity",
  "/collection",
  "/account",
  "/checkout",
  "/admin",
];

const PROTECTED_API_PREFIXES = [
  "/api/templates",
  "/api/quotes",
  "/api/jobs",
  "/api/assets",
  "/api/likes",
  "/api/guest",
  "/api/checkout",
  "/api/account",
  "/api/reports",
  "/api/orders",
];

function randomId() {
  return crypto.randomUUID();
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasPrincipal = req.cookies.has(PRINCIPAL_COOKIE);
  const ageVerified = req.cookies.get(AGE_COOKIE)?.value === "1";

  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some((p) => pathname.startsWith(p));
  const isProtectedApi = PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p));

  if ((isProtectedPage || isProtectedApi) && !ageVerified) {
    if (isProtectedApi) {
      return NextResponse.json({ error: "age_verification_required" }, { status: 403 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  let res = NextResponse.next();
  if (!hasPrincipal) {
    res.cookies.set(PRINCIPAL_COOKIE, randomId(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
