import { cookies } from "next/headers";

export const ADMIN_COOKIE = "pxx_admin";
// Prototype-only passcode; a real build gates this with proper admin auth/roles.
export const ADMIN_PASSCODE = "admin123";

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return store.get(ADMIN_COOKIE)?.value === "1";
}
