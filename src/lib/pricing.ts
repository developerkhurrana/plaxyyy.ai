import type { Duration, Mode, Resolution, Template } from "./types";

export const PRICING_VERSION = "v1-2026-12-13";

export const IMAGE_CREDITS = 10;

const VIDEO_CREDITS: Record<Resolution, Record<Duration, number>> = {
  "480p": { 5: 25, 10: 50 },
  "768p": { 5: 50, 10: 100 },
};

export const CREDIT_PACKS = [
  { id: "pack-100", credits: 100, amountInr: 100 },
  { id: "pack-400", credits: 400, amountInr: 400 },
  { id: "pack-1000", credits: 1000, amountInr: 1000 },
] as const;

export const QUOTE_TTL_MS = 5 * 60 * 1000;

export const MAX_ACTIVE_JOBS = { guest: 1, member: 2 } as const;

export function computeCost(params: {
  mode: Mode;
  resolution: Resolution;
  duration: Duration;
  needsNewSourceImage: boolean;
}): number {
  const { mode, resolution, duration, needsNewSourceImage } = params;
  if (mode === "image") return IMAGE_CREDITS;
  const videoCost = VIDEO_CREDITS[resolution][duration];
  return videoCost + (needsNewSourceImage ? IMAGE_CREDITS : 0);
}

/** Starting credit cost shown on an Explore card, before any trial discount. */
export function startingCostForTemplate(t: Template): number {
  return (
    t.baseCostOverride ??
    computeCost({
      mode: t.defaultMode,
      resolution: t.defaultResolution,
      duration: t.defaultDuration,
      needsNewSourceImage: false,
    })
  );
}

export function smallestSufficientPack(deficit: number) {
  return (
    CREDIT_PACKS.find((p) => p.credits >= deficit) ??
    CREDIT_PACKS[CREDIT_PACKS.length - 1]
  );
}
