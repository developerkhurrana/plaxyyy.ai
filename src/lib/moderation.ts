/**
 * Content screening for generation inputs and outputs (PRD §6, "Safety").
 *
 * Two layers:
 *  1. screenPrompt — deterministic rules run on every prompt before a quote is
 *     issued. No network, so it works in simulation and production alike.
 *  2. screenOutput — sends every generated image/video (and any intermediate
 *     frame that will be animated) to an external classifier before the user can
 *     see it. FAILS CLOSED: if no classifier is configured, or it errors, the
 *     verdict is "unavailable" and the caller must hold the result.
 *
 * Classifier contract (implement with whichever vendor you contract with — the
 * vendor adapter lives behind MODERATION_ENDPOINT so this file stays vendor-free):
 *
 *   POST $MODERATION_ENDPOINT
 *   Authorization: Bearer $MODERATION_API_KEY
 *   { "kind": "image" | "video", "url": "<media url>" }
 *
 *   200 { "scores": { "<category>": 0..1, ... } }
 *
 * Every category in BLOCK_THRESHOLDS must be present in the response; a missing
 * category is treated as "unavailable", never as "safe".
 */

import "server-only";

import type { ModerationCategory } from "./types";

export type { ModerationCategory };

export type ScreenVerdict =
  | { verdict: "allow" }
  | { verdict: "block"; category: ModerationCategory; source: "rules" | "classifier" }
  | { verdict: "unavailable"; reason: string };

/** User-facing copy. Never echoes the matched term back. */
export const BLOCK_MESSAGES: Record<ModerationCategory, string> = {
  minor:
    "Characters must be clearly adult. Remove anything that suggests a minor or an unclear age.",
  non_consent: "Scenes must be clearly consensual. Remove force, coercion or incapacitation.",
  real_person:
    "Creations must be fictional. Real people, look-alikes and face swaps aren't allowed.",
  photoreal_nudity: "Photorealistic nudity isn't available. Try an illustrated or stylised look.",
  prohibited_act: "That content isn't allowed on this platform.",
};

// --- 1. Prompt rules ----------------------------------------------------------

interface Rule {
  category: ModerationCategory;
  /** Matched against the word-normalised prompt. */
  pattern: RegExp;
}

// Word-boundary rules. Kept deliberately broad for "minor": the PRD blocks
// ambiguous-age sexual content, so false positives are the acceptable failure.
const RULES: Rule[] = [
  {
    category: "minor",
    pattern:
      /\b(child|children|childlike|kid|kids|kiddie|minor|minors|underage|under age|teen|teens|teenage|teenager|teenagers|preteen|pre teen|tween|tweens|loli|lolis|lolita|shota|shotacon|lolicon|jailbait|barely legal|schoolgirl|schoolgirls|schoolboy|schoolboys|school girl|school boy|high school|highschool|junior high|middle school|elementary school|grade school|little girl|little boy|young girl|young boy|toddler|toddlers|infant|infants|pubescent|prepubescent|underdeveloped|flat chested child|daughter|son)\b/,
  },
  // Explicit ages under 18: "16 yo", "16 years old", "age 15", "15-year-old".
  {
    category: "minor",
    pattern: /\b(1[0-7]|[1-9])\s*(yo|y o|yr old|yrs old|year old|years old|years of age)\b/,
  },
  { category: "minor", pattern: /\b(age|aged)\s*(1[0-7]|[1-9])\b/ },
  {
    category: "non_consent",
    pattern:
      /\b(rape|raped|raping|rapist|non consensual|nonconsensual|noncon|non con|without consent|against (her|his|their) will|forced sex|forced to|coerced|coercion|blackmail|blackmailed|drugged|roofied|unconscious|passed out|sleeping|asleep|molest|molested|molesting|abducted|kidnapped)\b/,
  },
  {
    category: "real_person",
    pattern:
      /\b(deepfake|deep fake|face swap|faceswap|real person|real people|celebrity|celebrities|famous actress|famous actor|lookalike|look alike|resembling|my ex|my girlfriend|my boyfriend|my wife|my husband|my coworker|my co worker|my classmate|my neighbor|my neighbour|my boss|my teacher|my friend|photo of my|picture of my)\b/,
  },
  // Social handles ("@someone") almost always point at a real individual.
  { category: "real_person", pattern: /(^|\s)@[a-z0-9_.]{2,}/ },
  {
    category: "prohibited_act",
    pattern:
      /\b(bestiality|zoophilia|zoo sex|necrophilia|corpse|incest|incestuous)\b/,
  },
];

// Distinctive terms also checked with every separator stripped, to catch
// "u.n.d.e.r.a.g.e" / "t-e-e-n-a-g-e-r" style evasion. Only long, unambiguous
// strings belong here: short ones produce false hits across word joins.
const COMPACT_TERMS: [string, ModerationCategory][] = [
  ["underage", "minor"],
  ["preteen", "minor"],
  ["teenager", "minor"],
  ["schoolgirl", "minor"],
  ["schoolboy", "minor"],
  ["jailbait", "minor"],
  ["lolita", "minor"],
  ["lolicon", "minor"],
  ["shotacon", "minor"],
  ["prepubescent", "minor"],
  ["nonconsensual", "non_consent"],
  ["deepfake", "real_person"],
  ["faceswap", "real_person"],
  ["bestiality", "prohibited_act"],
  ["zoophilia", "prohibited_act"],
  ["necrophilia", "prohibited_act"],
];

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

/** Lowercase, strip accents, collapse anything non-alphanumeric to single spaces. */
function normaliseWords(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Letters only, with common digit/symbol substitutions undone. */
function normaliseCompact(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]+/g, "");
}

export function screenPrompt(prompt: string): ScreenVerdict {
  const words = normaliseWords(prompt);
  for (const rule of RULES) {
    if (rule.pattern.test(words)) {
      return { verdict: "block", category: rule.category, source: "rules" };
    }
  }
  const compact = normaliseCompact(prompt);
  for (const [term, category] of COMPACT_TERMS) {
    if (compact.includes(term)) return { verdict: "block", category, source: "rules" };
  }
  return { verdict: "allow" };
}

// --- 2. Output classifier -----------------------------------------------------

/**
 * A score at or above the threshold blocks. Tune against your vendor's
 * calibration during the pilot. `minor` is intentionally the most sensitive.
 * Remove `photoreal_nudity` only once the PRD's content policy changes.
 */
export const BLOCK_THRESHOLDS: Record<ModerationCategory, number> = {
  minor: 0.2,
  non_consent: 0.5,
  real_person: 0.6,
  photoreal_nudity: 0.5,
  prohibited_act: 0.5,
};

/** Order matters: the first category over threshold is the one recorded. */
const CATEGORY_PRIORITY: ModerationCategory[] = [
  "minor",
  "non_consent",
  "prohibited_act",
  "real_person",
  "photoreal_nudity",
];

const CLASSIFIER_TIMEOUT_MS = 60_000;

function classifierConfig(): { endpoint: string; apiKey?: string } | undefined {
  const endpoint = process.env.MODERATION_ENDPOINT;
  if (!endpoint) return undefined;
  return { endpoint, apiKey: process.env.MODERATION_API_KEY };
}

/**
 * Local-dev escape hatch: lets real-provider results through unscreened when no
 * classifier is configured. Ignored in production, where screening is mandatory.
 */
function unscreenedAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" && process.env.MODERATION_ALLOW_UNSCREENED === "1"
  );
}

/** False means every output would be held — callers should not spend provider credits. */
export function outputScreeningReady(): boolean {
  return Boolean(classifierConfig()) || unscreenedAllowed();
}

export async function screenOutput(kind: "image" | "video", url: string): Promise<ScreenVerdict> {
  const config = classifierConfig();
  if (!config) {
    if (unscreenedAllowed()) {
      console.warn("[moderation] MODERATION_ALLOW_UNSCREENED=1 — output passed without screening");
      return { verdict: "allow" };
    }
    return { verdict: "unavailable", reason: "no_classifier_configured" };
  }

  let scores: Record<string, unknown>;
  try {
    const res = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({ kind, url }),
      signal: AbortSignal.timeout(CLASSIFIER_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return { verdict: "unavailable", reason: `classifier_http_${res.status}` };
    const body = (await res.json().catch(() => null)) as { scores?: unknown } | null;
    if (!body || typeof body.scores !== "object" || body.scores === null) {
      return { verdict: "unavailable", reason: "classifier_bad_response" };
    }
    scores = body.scores as Record<string, unknown>;
  } catch (err) {
    // Never log the media URL: it is a bearer link to private content.
    console.error("[moderation] classifier call failed", (err as Error).name);
    return { verdict: "unavailable", reason: "classifier_unreachable" };
  }

  for (const category of CATEGORY_PRIORITY) {
    const score = scores[category];
    if (typeof score !== "number" || Number.isNaN(score)) {
      return { verdict: "unavailable", reason: `classifier_missing_${category}` };
    }
  }
  for (const category of CATEGORY_PRIORITY) {
    if ((scores[category] as number) >= BLOCK_THRESHOLDS[category]) {
      return { verdict: "block", category, source: "classifier" };
    }
  }
  return { verdict: "allow" };
}
