import { NextResponse } from "next/server";
import { listAllJobsForAdmin } from "@/lib/store";
import { requireRole } from "@/lib/admin";

export async function GET() {
  if (!(await requireRole(["support", "admin"]))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ items: await listAllJobsForAdmin() });
}
