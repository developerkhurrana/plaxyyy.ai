import { NextResponse } from "next/server";
import { updateTemplate } from "@/lib/store";
import { requireRole } from "@/lib/admin";
import type { TemplateUpdateInput } from "@/lib/store";

const PATCHABLE_FIELDS = [
  "title",
  "description",
  "category",
  "prompt",
  "coverUrl",
  "previewUrl",
  "tags",
  "modes",
  "defaultMode",
  "defaultRatio",
  "defaultResolution",
  "defaultDuration",
  "allowedRatios",
  "allowedResolutions",
  "allowedDurations",
  "baseCostOverride",
  "estWaitImageSec",
  "estWaitVideoSec",
] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin");
  if (!session) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_body" }, { status: 422 });

  const input: TemplateUpdateInput = {};
  for (const field of PATCHABLE_FIELDS) {
    if (body[field] !== undefined) (input as Record<string, unknown>)[field] = body[field];
  }

  const result = await updateTemplate(id, input);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.error === "not_found" ? 404 : 422 });
  }
  console.log(`[admin] ${session.email} edited template ${result.id} -> version ${result.version}`);
  return NextResponse.json({ template: result });
}
