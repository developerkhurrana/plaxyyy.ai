import { NextResponse } from "next/server";
import { listModerationEvents } from "@/lib/store";
import { requireRole } from "@/lib/admin";

// Blocked prompts and outputs, suspected-minor cases first. Media URLs are
// returned to staff only, for review and mandatory reporting.
export async function GET() {
  if (!(await requireRole(["support", "admin"]))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ items: await listModerationEvents() });
}
