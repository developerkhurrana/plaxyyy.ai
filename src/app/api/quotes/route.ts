import { NextResponse } from "next/server";
import { createQuote, getTemplate } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import type { Duration, Mode, Ratio, Resolution, Template } from "@/lib/types";

const RATIOS: Ratio[] = ["1:1", "4:5", "9:16"];
const RESOLUTIONS: Resolution[] = ["480p", "768p"];
const DURATIONS: Duration[] = [5, 10];
const MODES: Mode[] = ["image", "video"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_body" }, { status: 422 });

  const { templateId, mode, resolution, duration, ratio, sourceAssetId } = body;
  let { prompt } = body;

  if (!MODES.includes(mode) || !RATIOS.includes(ratio) || !RESOLUTIONS.includes(resolution) || !DURATIONS.includes(duration)) {
    return NextResponse.json({ error: "invalid_settings" }, { status: 422 });
  }
  if (mode === "video" && resolution === "1080p") {
    return NextResponse.json({ error: "resolution_deferred" }, { status: 422 });
  }

  let template: Template | undefined;
  if (templateId) {
    template = getTemplate(templateId);
    if (!template) return NextResponse.json({ error: "template_not_found" }, { status: 404 });
    if (template.disabled) return NextResponse.json({ error: "template_disabled" }, { status: 409 });
    if (!template.modes.includes(mode)) {
      return NextResponse.json({ error: "invalid_template_options" }, { status: 422 });
    }
    if (
      !template.allowedRatios.includes(ratio) ||
      !template.allowedResolutions.includes(resolution) ||
      !template.allowedDurations.includes(duration)
    ) {
      return NextResponse.json({ error: "invalid_template_options" }, { status: 422 });
    }
    // Locked templates own the prompt server-side; a client-sent prompt is ignored.
    if (template.promptLocked) prompt = template.prompt;
  }

  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    return NextResponse.json({ error: "invalid_prompt" }, { status: 422 });
  }

  const principal = await requirePrincipal();
  if (principal.kind === "guest") {
    return NextResponse.json({ error: "signin_required" }, { status: 403 });
  }

  const quote = createQuote({
    principalId: principal.id,
    templateId,
    mode,
    resolution,
    duration,
    ratio,
    prompt,
    sourceAssetId,
    costOverride: template?.baseCostOverride,
    trialEligible: !template || template.tags.includes("free-trial"),
  });

  return NextResponse.json({
    quoteId: quote.id,
    cost: quote.cost,
    usesTrial: quote.usesTrial,
    expiresAt: quote.expiresAt,
    balance: principal.balance,
  });
}
