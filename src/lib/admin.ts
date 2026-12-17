import { cookies } from "next/headers";
import { getAdminSession, loginAdmin, logoutAdmin } from "./store";
import type { AdminRole } from "./types";

export const ADMIN_SESSION_COOKIE = "pxx_admin_session";

export interface AdminSessionInfo {
  email: string;
  role: AdminRole;
}

/** Reads the current admin session from the cookie, if any (not yet role-checked). */
export async function getAdminSessionInfo(): Promise<AdminSessionInfo | undefined> {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  return await getAdminSession(token);
}

/** True for any signed-in admin account, regardless of role. */
export async function isAdmin(): Promise<boolean> {
  return Boolean(await getAdminSessionInfo());
}

/**
 * Enforces that the signed-in admin holds one of `roles`.
 * Use from API routes: `const session = await requireRole("admin"); if (!session) return 403;`
 */
export async function requireRole(
  roles: AdminRole | AdminRole[],
): Promise<AdminSessionInfo | undefined> {
  const session = await getAdminSessionInfo();
  if (!session) return undefined;
  const allowed = Array.isArray(roles) ? roles : [roles];
  return allowed.includes(session.role) ? session : undefined;
}

export async function signInAdmin(
  email: string,
  password: string,
): Promise<AdminSessionInfo | { error: "invalid_credentials" }> {
  const result = await loginAdmin(email, password);
  if ("error" in result) return result;

  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return { email: result.email, role: result.role };
}

export async function signOutAdmin(): Promise<void> {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) await logoutAdmin(token);
  store.delete(ADMIN_SESSION_COOKIE);
}
