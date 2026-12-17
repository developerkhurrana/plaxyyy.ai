import { NextResponse } from "next/server";
import { createTemplate, listAllTemplatesForAdmin, setTemplateDisabled } from "@/lib/store";
import { requireRole } from "@/lib/admin";
import type { TemplateCreateInput } from "@/lib/store";

export async function GET() {
  if (!(await requireRole(["support", "admin"]))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ items: await listAllTemplatesForAdmin() });
}

export async function POST(req: Request) {
  // Publishing/pausing and creating templates are both admin-only (not support).
  const session = await requireRole("admin");
  if (!session) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_body" }, { status: 422 });

  // Publish/pause toggle: exactly { id, disabled }.
  const isToggle =
    typeof body.id === "string" && typeof body.disabled === "boolean" && Object.keys(body).length === 2;
  if (isToggle) {
    const template = await setTemplateDisabled(body.id, body.disabled);
    if (!template) return NextResponse.json({ error: "not_found" }, { status: 404 });
    console.log(`[admin] ${session.email} ${body.disabled ? "paused" : "published"} template ${template.id}`);
    return NextResponse.json({ template });
  }

  // Otherwise, create a new template.
  if (
    typeof body.id !== "string" ||
    typeof body.title !== "string" ||
    typeof body.prompt !== "string" ||
    typeof body.coverUrl !== "string" ||
    typeof body.category !== "string"
  ) {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const input: TemplateCreateInput = {
    id: body.id,
    title: body.title,
    description: typeof body.description === "string" ? body.description : "",
    category: body.category,
    prompt: body.prompt,
    coverUrl: body.coverUrl,
    previewUrl: typeof body.previewUrl === "string" ? body.previewUrl : undefined,
    tags: Array.isArray(body.tags) ? body.tags : undefined,
    modes: Array.isArray(body.modes) ? body.modes : undefined,
    defaultMode: body.defaultMode,
    defaultRatio: body.defaultRatio,
    defaultResolution: body.defaultResolution,
    defaultDuration: body.defaultDuration,
    allowedRatios: Array.isArray(body.allowedRatios) ? body.allowedRatios : undefined,
    allowedResolutions: Array.isArray(body.allowedResolutions) ? body.allowedResolutions : undefined,
    allowedDurations: Array.isArray(body.allowedDurations) ? body.allowedDurations : undefined,
    baseCostOverride: typeof body.baseCostOverride === "number" ? body.baseCostOverride : null,
  };
  const result = await createTemplate(input);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.error === "id_taken" ? 409 : 422 });
  }
  console.log(`[admin] ${session.email} created template ${result.id}`);
  return NextResponse.json({ template: result }, { status: 201 });
}
