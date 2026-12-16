import { NextResponse } from "next/server";
import { listAllTemplatesForAdmin, setTemplateDisabled } from "@/lib/store";
import { requireRole } from "@/lib/admin";

export async function GET() {
  if (!(await requireRole(["support", "admin"]))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ items: listAllTemplatesForAdmin() });
}

export async function POST(req: Request) {
  // Publishing/pausing templates is an admin-only (not support) action.
  if (!(await requireRole("admin"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || typeof body?.disabled !== "boolean") {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const template = setTemplateDisabled(body.id, body.disabled);
  if (!template) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ template });
}
