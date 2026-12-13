import { NextResponse } from "next/server";
import { listAllJobsForAdmin } from "@/lib/store";
import { isAdmin } from "@/lib/admin";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ items: await listAllJobsForAdmin() });
}
