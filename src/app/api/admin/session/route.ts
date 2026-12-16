import { NextResponse } from "next/server";
import { getAdminSessionInfo } from "@/lib/admin";

export async function GET() {
  const session = await getAdminSessionInfo();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json(session);
}
