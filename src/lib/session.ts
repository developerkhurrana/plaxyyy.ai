import { cookies } from "next/headers";
import { getOrCreateGuest } from "./store";
import type { Principal } from "./types";

export const PRINCIPAL_COOKIE = "pxx_pid";
export const AGE_COOKIE = "pxx_age_ok";

export async function getPrincipalId(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(PRINCIPAL_COOKIE)?.value;
}

export async function requirePrincipal(): Promise<Principal> {
  const id = await getPrincipalId();
  if (!id) {
    throw new Error("No principal cookie present; middleware should have set one.");
  }
  return await getOrCreateGuest(id);
}

export async function isAgeVerified(): Promise<boolean> {
  const store = await cookies();
  return store.get(AGE_COOKIE)?.value === "1";
}
