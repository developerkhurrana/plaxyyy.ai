import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type {
  AdminAccount,
  AdminRole,
  AdminSession,
  Asset,
  Job,
  JobStatus,
  LedgerEntry,
  Mode,
  ModerationCategory,
  ModerationEvent,
  Order,
  Principal,
  Quote,
  Report,
  Template,
} from "./types";
import { computeCost, QUOTE_TTL_MS, MAX_ACTIVE_JOBS } from "./pricing";
import { STYLE_OPTIONS as STYLES, SETTING_OPTIONS as SETTINGS } from "./options";
import {
  createImageTask,
  editImageTask,
  createVideoTask,
  getTask as getProviderTask,
  waitForTask,
  type SpicyTaskData,
} from "./spicyapi";
import { outputScreeningReady, screenOutput } from "./moderation";

// --- Seed templates -------------------------------------------------------
// Covers/previews are not yet produced, so these fall back to a gradient
// swatch like before; `coverUrl`/`previewUrl` are required for anything
// created through the admin API (see createTemplate). Prompts below are
// original, fictional-adult-only recipes per the templates PRD's content
// rules — no real names, no underage cues, one primary action each.

const SEED_CREATED_AT = Date.UTC(2026, 11, 13);

function tpl(
  id: string,
  title: string,
  description: string,
  category: Template["category"],
  tags: Template["tags"],
  swatch: string,
  prompt: string,
  sortOrder: number,
  overrides: Partial<Template> = {},
): Template {
  const modes: Mode[] = category === "video" ? ["image", "video"] : ["image"];
  return {
    id,
    title,
    description,
    category,
    tags,
    swatch,
    prompt,
    promptLocked: true,
    styles: STYLES.slice(0, 4),
    settings: SETTINGS.slice(0, 4),
    modes,
    defaultMode: modes[0],
    defaultRatio: "9:16",
    defaultResolution: "480p",
    defaultDuration: 5,
    allowedRatios: ["1:1", "4:5", "9:16"],
    allowedResolutions: category === "video" ? ["480p", "768p"] : ["480p"],
    allowedDurations: [5, 10],
    baseCostOverride: null,
    sortOrder,
    estWaitImageSec: 60,
    estWaitVideoSec: 240,
    createdAt: SEED_CREATED_AT,
    updatedAt: SEED_CREATED_AT,
    version: 1,
    ...overrides,
  };
}

const TEMPLATES: Template[] = [
  tpl("t1", "Moonlit Duet", "A fictional starlit encounter template.", "video", ["trending", "video"], "from-violet-500 to-fuchsia-600", "Neutral camera, slow push-in on a fictional adult couple on a moonlit balcony; gentle slow-dance motion, fabric and hair drifting in a light breeze, soft rim light from the moon, 8 seconds, cinematic depth of field.", 1),
  tpl("t2", "Neon Muse", "Cyberpunk-styled fictional portrait.", "image", ["trending", "picture", "free-trial"], "from-cyan-500 to-blue-600", "Fictional adult subject lit by magenta and cyan neon signage, rain-slicked city backdrop, reflective wet-look jacket, confident three-quarter pose, shallow depth of field, cyberpunk portrait photography style.", 2),
  tpl("t3", "Garden Reverie", "Soft daylight fictional character scene.", "image", ["new", "picture"], "from-emerald-400 to-teal-600", "Fictional adult subject seated in a sunlit botanical garden, soft diffused daylight, pastel florals in the background, relaxed candid pose, shallow depth of field, warm natural color grade.", 3),
  tpl("t4", "Velvet Noir", "Moody noir-styled fictional character.", "image", ["picture"], "from-slate-600 to-slate-900", "Fictional adult subject in high-contrast black-and-white noir lighting, single hard key light casting long shadows, smoke tendrils in the air, classic film-noir portrait composition.", 4),
  tpl("t5", "Rooftop Whisper", "Dusk rooftop fictional character clip.", "video", ["new", "video"], "from-orange-400 to-pink-600", "Neutral camera, static wide shot of a fictional adult subject on a city rooftop at dusk, string lights swaying gently overhead, subject turns toward camera and smiles, 8 seconds, warm golden-hour color grade.", 5),
  tpl("t6", "Pastel Dreams", "Anime-inspired fictional portrait.", "image", ["trending", "new", "picture"], "from-pink-300 to-purple-400", "Fictional adult subject rendered in a soft anime-inspired illustration style, pastel color palette, oversized dreamy eyes, cherry-blossom backdrop, gentle rim lighting.", 6),
  tpl("t7", "Studio Sessions", "Clean studio-lit fictional character.", "image", ["picture"], "from-zinc-400 to-zinc-700", "Fictional adult subject against a seamless grey studio backdrop, clean three-point lighting, editorial fashion-catalog pose, crisp focus, neutral color grade.", 7),
  tpl("t8", "Afterglow", "Golden-hour fictional character clip.", "video", ["trending", "video"], "from-amber-400 to-red-500", "Neutral camera, slow orbit around a fictional adult subject standing in an open field at golden hour, tall grass swaying, warm backlight flare, 8 seconds, dreamy soft-focus edges.", 8),
  tpl("t9", "City Lights", "Urban night fictional character scene.", "image", ["new", "picture"], "from-indigo-500 to-sky-600", "Fictional adult subject standing on a night-time city overlook, bokeh skyline lights behind, cool blue color grade, confident relaxed stance, shallow depth of field.", 9),
  tpl("t10", "Quiet Hours", "Intimate low-light fictional portrait.", "image", ["picture"], "from-rose-500 to-rose-800", "Fictional adult subject in a dim, intimate indoor setting lit by a single warm lamp, soft shadows, close three-quarter portrait, cozy muted color palette.", 10),
  tpl("t11", "Blush Motion", "Playful fictional character clip.", "video", ["video"], "from-fuchsia-400 to-purple-700", "Neutral camera, medium shot of a fictional adult subject in a softly lit pastel room, playful spin-and-laugh motion, fabric flowing outward, 8 seconds, bright airy color grade.", 11),
  tpl("t12", "Classic Elegance", "Timeless studio fictional portrait.", "image", ["new", "picture"], "from-yellow-400 to-amber-600", "Fictional adult subject in a timeless black-and-white studio portrait, soft Rembrandt lighting, elegant poised posture, classic glamour-photography composition.", 12, { disabled: true }),
];

// --- Global in-memory store -------------------------------------------------
// Persisted on globalThis so it survives Next.js dev-server module reloads.

interface DB {
  principals: Map<string, Principal>;
  templates: Map<string, Template>;
  likes: Set<string>; // `${principalId}:${templateId}`
  quotes: Map<string, Quote>;
  jobs: Map<string, Job>;
  assets: Map<string, Asset>;
  ledger: LedgerEntry[];
  orders: Map<string, Order>;
  paidOrderEvents: Set<string>;
  reports: Report[];
  moderationEvents: ModerationEvent[];
  idempotency: Map<string, string>; // `${principalId}:${key}` -> jobId
  adminAccounts: Map<string, AdminAccount>; // keyed by lowercased email
  adminSessions: Map<string, AdminSession>; // keyed by session token
}

function createDB(): DB {
  const templates = new Map(TEMPLATES.map((t) => [t.id, t]));
  return {
    principals: new Map(),
    templates,
    likes: new Set(),
    quotes: new Map(),
    jobs: new Map(),
    assets: new Map(),
    ledger: [],
    orders: new Map(),
    paidOrderEvents: new Set(),
    reports: [],
    moderationEvents: [],
    idempotency: new Map(),
    adminAccounts: new Map(),
    adminSessions: new Map(),
  };
}

const g = globalThis as unknown as { __pxxDb?: DB };
export const db: DB = g.__pxxDb ?? (g.__pxxDb = createDB());
// A dev server hot-reloaded from an older build keeps its old DB object.
db.moderationEvents ??= [];

let idCounter = 0;
function nextId(prefix: string) {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}`;
}

// --- Admin accounts (RBAC) --------------------------------------------------
// Seeded from env on first access so a real deployment sets real credentials
// (ADMIN_SUPPORT_EMAIL/PASSWORD, ADMIN_OWNER_EMAIL/PASSWORD) instead of a
// shared passcode. Falls back to clearly-labeled local-dev defaults.

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function seedAdminAccount(email: string, password: string, role: AdminRole) {
  const key = email.toLowerCase();
  if (db.adminAccounts.has(key)) return;
  db.adminAccounts.set(key, {
    id: nextId("admin"),
    email: key,
    role,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  });
}

if (db.adminAccounts.size === 0) {
  seedAdminAccount(
    process.env.ADMIN_OWNER_EMAIL ?? "owner@plaxyyy.local",
    process.env.ADMIN_OWNER_PASSWORD ?? "change-me-owner",
    "admin",
  );
  seedAdminAccount(
    process.env.ADMIN_SUPPORT_EMAIL ?? "support@plaxyyy.local",
    process.env.ADMIN_SUPPORT_PASSWORD ?? "change-me-support",
    "support",
  );
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function loginAdmin(
  email: string,
  password: string,
): { token: string; role: AdminRole; email: string } | { error: "invalid_credentials" } {
  const account = db.adminAccounts.get(email.toLowerCase());
  if (!account || !verifyPassword(password, account.passwordHash)) {
    return { error: "invalid_credentials" };
  }
  const token = randomBytes(32).toString("hex");
  db.adminSessions.set(token, {
    token,
    accountId: account.id,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return { token, role: account.role, email: account.email };
}

export function logoutAdmin(token: string): void {
  db.adminSessions.delete(token);
}

export function getAdminSession(
  token: string | undefined,
): { email: string; role: AdminRole } | undefined {
  if (!token) return undefined;
  const session = db.adminSessions.get(token);
  if (!session) return undefined;
  if (session.expiresAt < Date.now()) {
    db.adminSessions.delete(token);
    return undefined;
  }
  const account = [...db.adminAccounts.values()].find((a) => a.id === session.accountId);
  if (!account) return undefined;
  return { email: account.email, role: account.role };
}

// --- Principals ---------------------------------------------------------

export function getOrCreateGuest(id: string): Principal {
  let p = db.principals.get(id);
  if (!p) {
    p = {
      id,
      kind: "guest",
      balance: 0,
      trialAvailable: true,
      createdAt: Date.now(),
    };
    db.principals.set(id, p);
  }
  return p;
}

export function getPrincipal(id: string): Principal | undefined {
  return db.principals.get(id);
}

export function claimGuest(guestId: string, email: string): Principal {
  const guest = getOrCreateGuest(guestId);
  if (guest.kind === "member") return guest; // already claimed, idempotent
  guest.kind = "member";
  guest.email = email;
  guest.claimedFromGuestId = guestId;
  return guest;
}

export function adjustCredits(
  principalId: string,
  amount: number,
  reason: string,
  actor: string,
): LedgerEntry {
  const p = getOrCreateGuest(principalId);
  p.balance += amount;
  const entry: LedgerEntry = {
    id: nextId("ledg"),
    principalId,
    type: "admin_adjustment",
    amount,
    reason,
    actor,
    createdAt: Date.now(),
  };
  db.ledger.push(entry);
  return entry;
}

export function listLedger(principalId: string): LedgerEntry[] {
  return db.ledger
    .filter((e) => e.principalId === principalId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// --- Templates & likes ----------------------------------------------------

function sortTemplates(items: Template[]): Template[] {
  return items.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export function listTemplates(filter?: string): Template[] {
  const all = sortTemplates([...db.templates.values()]).filter((t) => !t.disabled);
  if (!filter || filter === "all") return all;
  return all.filter((t) => t.tags.includes(filter as Template["tags"][number]));
}

export function getTemplate(id: string): Template | undefined {
  return db.templates.get(id);
}

export function getPublishedTemplate(id: string): Template | undefined {
  const t = db.templates.get(id);
  return t && !t.disabled ? t : undefined;
}

export function isLiked(principalId: string, templateId: string): boolean {
  return db.likes.has(`${principalId}:${templateId}`);
}

export function toggleLike(principalId: string, templateId: string): boolean {
  const key = `${principalId}:${templateId}`;
  if (db.likes.has(key)) {
    db.likes.delete(key);
    return false;
  }
  db.likes.add(key);
  return true;
}

export function listLikedTemplates(principalId: string): Template[] {
  const ids = [...db.likes]
    .filter((k) => k.startsWith(`${principalId}:`))
    .map((k) => k.split(":")[1]);
  const liked = ids
    .map((id) => getPublishedTemplate(id))
    .filter((t): t is Template => Boolean(t));
  return sortTemplates(liked);
}

// --- Quotes -----------------------------------------------------------

export function createQuote(input: {
  principalId: string;
  templateId?: string;
  mode: Quote["mode"];
  resolution: Quote["resolution"];
  duration: Quote["duration"];
  ratio: Quote["ratio"];
  prompt: string;
  sourceAssetId?: string;
  /** Template's baseCostOverride, when bound to one; null/undefined uses computeCost(). */
  costOverride?: number | null;
  /** False when bound to a template without the free-trial tag. */
  trialEligible?: boolean;
}): Quote {
  const principal = getOrCreateGuest(input.principalId);
  const needsNewSourceImage = input.mode === "video" && !input.sourceAssetId;
  const trialEligible = input.trialEligible ?? true;
  const usesTrial =
    trialEligible && input.mode === "image" && principal.trialAvailable && principal.balance === 0;
  const rawCost =
    input.costOverride ??
    computeCost({
      mode: input.mode,
      resolution: input.resolution,
      duration: input.duration,
      needsNewSourceImage,
    });
  const cost = usesTrial ? 0 : rawCost;
  const quote: Quote = {
    id: nextId("quo"),
    principalId: input.principalId,
    templateId: input.templateId,
    mode: input.mode,
    resolution: input.resolution,
    duration: input.duration,
    ratio: input.ratio,
    cost,
    usesTrial,
    createdAt: Date.now(),
    expiresAt: Date.now() + QUOTE_TTL_MS,
    prompt: input.prompt,
    sourceAssetId: input.sourceAssetId,
  };
  db.quotes.set(quote.id, quote);
  return quote;
}

export function getQuote(id: string): Quote | undefined {
  return db.quotes.get(id);
}

// --- Jobs ---------------------------------------------------------------

const PHASES: Record<string, { queued: number; processing: number; checking: number }> = {
  image: { queued: 1500, processing: 3000, checking: 1500 },
  "video-480p-5": { queued: 2000, processing: 8000, checking: 2000 },
  "video-480p-10": { queued: 2000, processing: 14000, checking: 2000 },
  "video-768p-5": { queued: 2000, processing: 12000, checking: 2000 },
  "video-768p-10": { queued: 2000, processing: 20000, checking: 2000 },
};

function phaseKeyFor(job: Job): string {
  if (job.mode === "image") return "image";
  return `video-${job.resolution}-${job.duration}`;
}

function hashOutcome(jobId: string): "ready" | "rejected" | "failed" {
  let h = 0;
  for (let i = 0; i < jobId.length; i += 1) h = (h * 31 + jobId.charCodeAt(i)) % 1000;
  if (h < 850) return "ready"; // ~85%
  if (h < 920) return "rejected"; // ~7%
  return "failed"; // ~8%
}

export async function countActiveJobs(principalId: string): Promise<number> {
  const jobs = [...db.jobs.values()].filter((j) => j.principalId === principalId);
  const resolved = await Promise.all(jobs.map((job) => refreshJob(job)));
  return resolved.filter((j) => !["ready", "rejected", "failed"].includes(j.status)).length;
}

export type CreateJobError =
  | { code: "quote_expired" }
  | { code: "quote_not_found" }
  | { code: "quote_used" }
  | { code: "insufficient_funds"; deficit: number }
  | { code: "rate_limited" }
  | { code: "screening_unavailable" };

export async function createJob(
  principalId: string,
  quoteId: string,
  idempotencyKey?: string,
): Promise<{ job: Job } | { error: CreateJobError }> {
  if (idempotencyKey) {
    const existingId = db.idempotency.get(`${principalId}:${idempotencyKey}`);
    if (existingId) {
      const existing = db.jobs.get(existingId);
      if (existing) return { job: await refreshJob(existing) };
    }
  }

  const quote = db.quotes.get(quoteId);
  if (!quote || quote.principalId !== principalId) return { error: { code: "quote_not_found" } };
  if (quote.expiresAt < Date.now()) return { error: { code: "quote_expired" } };
  // Fail closed: never spend provider credits on output we could not screen.
  if (providerEnabled() && !outputScreeningReady()) {
    return { error: { code: "screening_unavailable" } };
  }

  const principal = getOrCreateGuest(principalId);
  const limit = MAX_ACTIVE_JOBS[principal.kind];
  if ((await countActiveJobs(principalId)) >= limit) return { error: { code: "rate_limited" } };

  if (!quote.usesTrial && principal.balance < quote.cost) {
    return { error: { code: "insufficient_funds", deficit: quote.cost - principal.balance } };
  }

  const jobId = nextId("job");

  // Reserve: deduct balance (or consume trial) in one step. Logged even when
  // the trial makes this free, so "Transaction history" on /account shows
  // something right after a first-time user's free generation — not just
  // once they've spent real credits.
  if (quote.usesTrial) {
    principal.trialAvailable = false;
    db.ledger.push({
      id: nextId("ledg"),
      principalId,
      type: "trial_grant",
      amount: 0,
      reason: "Free trial used for job",
      jobId,
      createdAt: Date.now(),
    });
  } else if (quote.cost > 0) {
    principal.balance -= quote.cost;
    db.ledger.push({
      id: nextId("ledg"),
      principalId,
      type: "hold",
      amount: -quote.cost,
      reason: "Credits reserved for job",
      jobId,
      createdAt: Date.now(),
    });
  }

  const job: Job = {
    id: jobId,
    principalId,
    quoteId,
    templateId: quote.templateId,
    mode: quote.mode,
    resolution: quote.resolution,
    duration: quote.duration,
    ratio: quote.ratio,
    cost: quote.cost,
    usedTrial: quote.usesTrial,
    prompt: quote.prompt,
    sourceAssetId: quote.sourceAssetId,
    status: "queued",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  db.jobs.set(job.id, job);
  // consume the quote
  db.quotes.delete(quoteId);
  if (idempotencyKey) db.idempotency.set(`${principalId}:${idempotencyKey}`, job.id);

  if (providerEnabled()) {
    // Dispatch is fire-and-forget: the worker submits async and later polls
    // (via refreshJob) mutate this same job object in place.
    void dispatchToProvider(job).catch((err) => {
      console.error("[spicyapi] unexpected dispatch failure", job.id, err);
    });
  }

  return { job };
}

// --- SpicyAPI provider wiring -----------------------------------------------
// When SPICYAPI_API_KEY is unset, jobs fall back to the time-based simulation
// below (tickJob) so the app keeps working without a provider account.

function providerEnabled(): boolean {
  return Boolean(process.env.SPICYAPI_API_KEY);
}

async function generateOpeningFrame(job: Job): Promise<string> {
  const created = await createImageTask(
    { prompt: job.prompt, aspectRatio: job.ratio },
    `${job.id}-frame`,
  );
  const frame = await waitForTask(created.id, { timeoutMs: 90_000 });
  const url = frame.output?.[0]?.url;
  if (frame.state !== "completed" || !url) {
    throw new Error("Could not generate a source image to animate.");
  }
  // The frame is never shown to the user, but it is fed to the video model, so
  // it gets the same output check as any delivered image.
  const verdict = await screenOutput("image", url);
  if (verdict.verdict === "block") {
    recordModerationEvent({
      principalId: job.principalId,
      jobId: job.id,
      stage: "source_frame",
      category: verdict.category,
      source: verdict.source,
      mediaUrl: url,
      prompt: job.prompt,
    });
    throw new ScreeningBlockedError();
  }
  if (verdict.verdict === "unavailable") {
    console.warn("[moderation] source frame unscreened", job.id, verdict.reason);
    throw new ScreeningUnavailableError();
  }
  return url;
}

class ScreeningBlockedError extends Error {}
class ScreeningUnavailableError extends Error {}

const SCREENING_OFFLINE_REASON =
  "Safety screening is temporarily unavailable, so this result can't be released. Your credits were returned.";

async function createProviderTask(job: Job): Promise<SpicyTaskData> {
  const sourceAsset = job.sourceAssetId ? getAsset(job.sourceAssetId) : undefined;
  if (job.sourceAssetId && !sourceAsset?.url) {
    throw new Error("Source asset has no generated file to reuse.");
  }

  if (job.mode === "image") {
    return sourceAsset?.url
      ? editImageTask({ prompt: job.prompt, imageUrls: [sourceAsset.url] }, job.id)
      : createImageTask({ prompt: job.prompt, aspectRatio: job.ratio }, job.id);
  }

  const imageUrl = sourceAsset?.url ?? (await generateOpeningFrame(job));
  return createVideoTask(
    {
      prompt: job.prompt,
      imageUrl,
      resolution: job.resolution,
      durationSeconds: job.duration,
      generationMode: "cost", // matches the PRD's budgeted per-second pricing tier
    },
    job.id,
  );
}

async function dispatchToProvider(job: Job): Promise<void> {
  if (!outputScreeningReady()) {
    settleJob(job, "failed", undefined, SCREENING_OFFLINE_REASON);
    return;
  }
  try {
    const task = await createProviderTask(job);
    job.providerTaskId = task.id;
    job.providerModel = task.model;
    job.status = "processing";
    job.updatedAt = Date.now();
  } catch (err) {
    if (err instanceof ScreeningBlockedError) {
      settleJob(job, "rejected");
      return;
    }
    if (err instanceof ScreeningUnavailableError) {
      settleJob(job, "failed", undefined, SCREENING_OFFLINE_REASON);
      return;
    }
    console.error("[spicyapi] dispatch failed", job.id, err);
    settleJob(job, "failed");
  }
}

// --- Output screening -------------------------------------------------------
// A completed provider task moves to "checking" and its URL is parked on the job
// (pendingResultUrl) — no Asset exists, so the owner cannot reach it. It is only
// released once the classifier allows it. If the classifier is unavailable the
// result is held and retried; after SCREEN_HOLD_MS it is discarded and refunded.

const SCREEN_RETRY_MS = 30_000;
const SCREEN_HOLD_MS = 30 * 60_000;
const screeningInFlight = new Map<string, Promise<void>>();

async function screenHeldResult(job: Job): Promise<void> {
  const url = job.pendingResultUrl;
  if (!url) return;
  job.lastScreenAttemptAt = Date.now();
  const verdict = await screenOutput(job.mode, url);
  if (job.status !== "checking") return; // settled elsewhere meanwhile

  if (verdict.verdict === "allow") {
    job.pendingResultUrl = undefined;
    settleJob(job, "ready", url);
    return;
  }
  if (verdict.verdict === "block") {
    recordModerationEvent({
      principalId: job.principalId,
      jobId: job.id,
      stage: "output",
      category: verdict.category,
      source: verdict.source,
      mediaUrl: url,
      prompt: job.prompt,
    });
    job.pendingResultUrl = undefined;
    settleJob(job, "rejected");
    return;
  }
  console.warn("[moderation] holding result", job.id, verdict.reason);
  if (Date.now() - (job.checkingSince ?? Date.now()) >= SCREEN_HOLD_MS) {
    job.pendingResultUrl = undefined;
    settleJob(job, "failed", undefined, SCREENING_OFFLINE_REASON);
  }
}

/** Runs (or joins) a screening attempt, rate-limited so polls don't hammer the classifier. */
async function runScreening(job: Job): Promise<Job> {
  const inFlight = screeningInFlight.get(job.id);
  if (inFlight) {
    await inFlight;
    return job;
  }
  if (job.lastScreenAttemptAt && Date.now() - job.lastScreenAttemptAt < SCREEN_RETRY_MS) {
    return job;
  }
  const attempt = screenHeldResult(job).finally(() => screeningInFlight.delete(job.id));
  screeningInFlight.set(job.id, attempt);
  await attempt;
  return job;
}

/** Refreshes a job's status, from the real provider when configured, else the simulation. */
async function refreshJob(job: Job): Promise<Job> {
  if (["ready", "rejected", "failed"].includes(job.status)) return job;
  if (!providerEnabled()) return tickJob(job);
  if (job.status === "checking" && job.pendingResultUrl) return runScreening(job);
  if (!job.providerTaskId) return job; // dispatch still in flight

  try {
    const task = await getProviderTask(job.providerTaskId);
    if (task.state === "completed") {
      const url = task.output?.[0]?.url;
      if (!url) {
        settleJob(job, "failed");
        return job;
      }
      job.status = "checking";
      job.pendingResultUrl = url;
      job.checkingSince = Date.now();
      job.updatedAt = Date.now();
      return runScreening(job);
    } else if (task.state === "failed" || task.state === "expired") {
      settleJob(job, "failed");
    } else if (job.status !== "processing") {
      job.status = "processing";
      job.updatedAt = Date.now();
    }
  } catch (err) {
    // Transient network/API error: leave status as-is, the next poll retries.
    console.error("[spicyapi] status poll failed", job.id, err);
  }
  return job;
}

function settleJob(
  job: Job,
  outcome: "ready" | "rejected" | "failed",
  resultUrl?: string,
  failureReasonOverride?: string,
) {
  job.status = outcome;
  job.updatedAt = Date.now();

  if (outcome === "ready") {
    const asset: Asset = {
      id: nextId("asset"),
      principalId: job.principalId,
      sourceJobId: job.id,
      parentAssetId: job.sourceAssetId,
      templateId: job.templateId,
      kind: job.mode,
      title: job.templateId ? `From ${getTemplate(job.templateId)?.title ?? "template"}` : "Custom creation",
      swatch: job.templateId ? getTemplate(job.templateId)?.swatch ?? "from-slate-500 to-slate-700" : "from-slate-500 to-slate-700",
      url: resultUrl,
      ratio: job.ratio,
      resolution: job.resolution,
      duration: job.mode === "video" ? job.duration : undefined,
      usedTrial: job.usedTrial,
      createdAt: Date.now(),
      deletionAt: undefined,
    };
    const principal = getPrincipal(job.principalId);
    if (principal?.kind === "guest") {
      asset.deletionAt = Date.now() + 24 * 60 * 60 * 1000;
    }
    db.assets.set(asset.id, asset);
    job.resultAssetId = asset.id;
    if (job.cost > 0 || job.usedTrial) {
      db.ledger.push({
        id: nextId("ledg"),
        principalId: job.principalId,
        type: "capture",
        amount: 0,
        reason: job.usedTrial ? "Free trial delivered — no charge" : "Reservation captured on delivery",
        jobId: job.id,
        createdAt: Date.now(),
      });
    }
    return;
  }

  // rejected or failed: release the reservation
  const principal = getOrCreateGuest(job.principalId);
  job.failureReason =
    outcome === "rejected"
      ? "This result didn't pass content screening. Your credits were returned."
      : "The generation provider failed to deliver. Your credits were returned.";
  if (failureReasonOverride) job.failureReason = failureReasonOverride;
  const releaseReason =
    outcome === "rejected" ? "Released after screening rejection" : "Released after provider failure";
  if (job.usedTrial) {
    principal.trialAvailable = true;
    db.ledger.push({
      id: nextId("ledg"),
      principalId: job.principalId,
      type: "release",
      amount: 0,
      reason: `${releaseReason} — free trial restored`,
      jobId: job.id,
      createdAt: Date.now(),
    });
  } else if (job.cost > 0) {
    principal.balance += job.cost;
    db.ledger.push({
      id: nextId("ledg"),
      principalId: job.principalId,
      type: "release",
      amount: job.cost,
      reason: releaseReason,
      jobId: job.id,
      createdAt: Date.now(),
    });
  }
}

export function tickJob(job: Job): Job {
  if (["ready", "rejected", "failed"].includes(job.status)) return job;
  const phase = PHASES[phaseKeyFor(job)];
  const elapsed = Date.now() - job.createdAt;
  let status: JobStatus = "queued";
  if (elapsed >= phase.queued + phase.processing + phase.checking) {
    settleJob(job, hashOutcome(job.id));
    return job;
  } else if (elapsed >= phase.queued + phase.processing) {
    status = "checking";
  } else if (elapsed >= phase.queued) {
    status = "processing";
  }
  if (job.status !== status) {
    job.status = status;
    job.updatedAt = Date.now();
  }
  return job;
}

/**
 * What a job's owner may see. Strips the unscreened provider URL and screening
 * bookkeeping — returning the raw Job would leak held output before release.
 */
export function toPublicJob(job: Job): Omit<Job, "pendingResultUrl" | "lastScreenAttemptAt"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pendingResultUrl, lastScreenAttemptAt, ...rest } = job;
  return rest;
}

export async function getJob(id: string): Promise<Job | undefined> {
  const job = db.jobs.get(id);
  if (!job) return undefined;
  return refreshJob(job);
}

export async function listJobs(principalId: string): Promise<Job[]> {
  const jobs = [...db.jobs.values()].filter((j) => j.principalId === principalId);
  const refreshed = await Promise.all(jobs.map((j) => refreshJob(j)));
  return refreshed.sort((a, b) => b.createdAt - a.createdAt);
}

export function retryJob(jobId: string): void {
  // A retry is a fresh user action: the old job stays as a historical record,
  // callers create a brand-new quote + job rather than mutating this one.
  void jobId;
}

// --- Assets ---------------------------------------------------------------

export function listAssets(principalId: string, kind?: Asset["kind"]): Asset[] {
  return [...db.assets.values()]
    .filter((a) => a.principalId === principalId && (!kind || a.kind === kind))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getAsset(id: string): Asset | undefined {
  return db.assets.get(id);
}

export function deleteAsset(id: string, principalId: string): boolean {
  const asset = db.assets.get(id);
  if (!asset) return true; // idempotent
  if (asset.principalId !== principalId) return false;
  db.assets.delete(id);
  return true;
}

// --- Orders / checkout ----------------------------------------------------

export function createOrder(principalId: string, packCredits: number, amountInr: number): Order {
  const order: Order = {
    id: nextId("ord"),
    principalId,
    packCredits,
    amountInr,
    status: "pending",
    createdAt: Date.now(),
  };
  db.orders.set(order.id, order);
  return order;
}

export function getOrder(id: string): Order | undefined {
  return db.orders.get(id);
}

export function settlePaymentEvent(orderId: string, eventId: string): { ok: true } | { ok: false; reason: string } {
  const order = db.orders.get(orderId);
  if (!order) return { ok: false, reason: "unknown_order" };
  if (db.paidOrderEvents.has(eventId)) return { ok: true }; // deduped, already processed
  db.paidOrderEvents.add(eventId);
  if (order.status === "paid") return { ok: true }; // single grant per order
  order.status = "paid";
  const principal = getOrCreateGuest(order.principalId);
  principal.balance += order.packCredits;
  db.ledger.push({
    id: nextId("ledg"),
    principalId: order.principalId,
    type: "purchase_grant",
    amount: order.packCredits,
    reason: `Pack purchase settled (order ${order.id})`,
    orderId: order.id,
    createdAt: Date.now(),
  });
  return { ok: true };
}

// --- Reports / admin --------------------------------------------------------

export function reportAsset(principalId: string, assetId: string, reason: string): Report {
  const report: Report = {
    id: nextId("rep"),
    principalId,
    assetId,
    reason,
    status: "open",
    createdAt: Date.now(),
  };
  db.reports.push(report);
  return report;
}

// --- Moderation events -------------------------------------------------------

export function recordModerationEvent(input: {
  principalId: string;
  jobId?: string;
  stage: ModerationEvent["stage"];
  category: ModerationCategory;
  source: ModerationEvent["source"];
  mediaUrl?: string;
  prompt: string;
}): ModerationEvent {
  const event: ModerationEvent = {
    id: nextId("mod"),
    ...input,
    urgent: input.category === "minor",
    status: "open",
    createdAt: Date.now(),
  };
  db.moderationEvents.push(event);
  if (event.urgent) {
    // Placeholder for the real escalation (pager / legal reporting workflow).
    console.error("[moderation] URGENT suspected-minor block", event.id, event.stage);
  }
  return event;
}

/** Urgent first, then newest first. */
export function listModerationEvents(): ModerationEvent[] {
  return [...db.moderationEvents].sort(
    (a, b) => Number(b.urgent) - Number(a.urgent) || b.createdAt - a.createdAt,
  );
}

export function listReports(): Report[] {
  return [...db.reports].sort((a, b) => b.createdAt - a.createdAt);
}

export async function listAllJobsForAdmin(): Promise<Job[]> {
  const refreshed = await Promise.all([...db.jobs.values()].map((j) => refreshJob(j)));
  return refreshed.sort((a, b) => b.createdAt - a.createdAt);
}

export function listAllTemplatesForAdmin(): Template[] {
  return sortTemplates([...db.templates.values()]);
}

export function setTemplateDisabled(id: string, disabled: boolean): Template | undefined {
  const t = db.templates.get(id);
  if (!t) return undefined;
  t.disabled = disabled;
  return t;
}

// --- Admin template CRUD ----------------------------------------------------

export interface TemplateCreateInput {
  id: string;
  title: string;
  description: string;
  category: Template["category"];
  prompt: string;
  coverUrl: string;
  previewUrl?: string;
  tags?: Template["tags"];
  modes?: Mode[];
  defaultMode?: Mode;
  defaultRatio?: Template["defaultRatio"];
  defaultResolution?: Template["defaultResolution"];
  defaultDuration?: Template["defaultDuration"];
  allowedRatios?: Template["allowedRatios"];
  allowedResolutions?: Template["allowedResolutions"];
  allowedDurations?: Template["allowedDurations"];
  baseCostOverride?: number | null;
  estWaitImageSec?: number;
  estWaitVideoSec?: number;
}

export type TemplateUpdateInput = Partial<Omit<TemplateCreateInput, "id">>;

const SLUG_RE = /^[a-z0-9-]+$/;
const HTTPS_RE = /^https:\/\//;

/** Validates fields shared by create and update; `isCreate` requires id/title/prompt/coverUrl/category. */
function validateTemplateFields(
  input: TemplateCreateInput | TemplateUpdateInput,
  isCreate: boolean,
): string | null {
  if (isCreate) {
    const c = input as TemplateCreateInput;
    if (!SLUG_RE.test(c.id)) return "invalid_id";
    if (!c.title?.trim()) return "missing_title";
    if (!c.category) return "missing_category";
    if (!c.coverUrl) return "missing_cover_url";
  }
  if ("title" in input && input.title !== undefined && !input.title.trim()) return "missing_title";
  if ("prompt" in input && input.prompt !== undefined) {
    const len = input.prompt.trim().length;
    if (len < 20 || len > 4000) return "invalid_prompt_length";
  } else if (isCreate) {
    return "invalid_prompt_length";
  }
  if ("coverUrl" in input && input.coverUrl !== undefined && !HTTPS_RE.test(input.coverUrl)) {
    return "invalid_cover_url";
  }
  if ("previewUrl" in input && input.previewUrl && !HTTPS_RE.test(input.previewUrl)) {
    return "invalid_preview_url";
  }
  if ("modes" in input && input.modes !== undefined && input.modes.length === 0) {
    return "empty_modes";
  } else if (isCreate && (input as TemplateCreateInput).modes === undefined) {
    // modes defaults from category below; not an error.
  }
  return null;
}

export function createTemplate(input: TemplateCreateInput): Template | { error: string } {
  if (db.templates.has(input.id)) return { error: "id_taken" };
  const error = validateTemplateFields(input, true);
  if (error) return { error };

  const modes = input.modes ?? (input.category === "video" ? ["image", "video"] : ["image"]);
  if (modes.length === 0) return { error: "empty_modes" };

  const now = Date.now();
  const maxSortOrder = Math.max(0, ...[...db.templates.values()].map((t) => t.sortOrder));
  const template: Template = {
    id: input.id,
    title: input.title,
    description: input.description ?? "",
    category: input.category,
    tags: input.tags ?? [],
    disabled: true, // created unpublished; a separate publish step flips this
    swatch: "from-neutral-700 to-neutral-900",
    coverUrl: input.coverUrl,
    previewUrl: input.previewUrl,
    prompt: input.prompt,
    promptLocked: true,
    styles: [],
    settings: [],
    modes,
    defaultMode: input.defaultMode ?? modes[0],
    defaultRatio: input.defaultRatio ?? "9:16",
    defaultResolution: input.defaultResolution ?? "480p",
    defaultDuration: input.defaultDuration ?? 5,
    allowedRatios: input.allowedRatios ?? ["1:1", "4:5", "9:16"],
    allowedResolutions: input.allowedResolutions ?? (modes.includes("video") ? ["480p", "768p"] : ["480p"]),
    allowedDurations: input.allowedDurations ?? [5, 10],
    baseCostOverride: input.baseCostOverride ?? null,
    sortOrder: maxSortOrder + 1,
    estWaitImageSec: input.estWaitImageSec ?? 60,
    estWaitVideoSec: input.estWaitVideoSec ?? 240,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
  db.templates.set(template.id, template);
  return template;
}

const RECIPE_FIELDS = ["prompt", "coverUrl", "previewUrl"] as const;

export function updateTemplate(id: string, input: TemplateUpdateInput): Template | { error: string } {
  const template = db.templates.get(id);
  if (!template) return { error: "not_found" };
  const error = validateTemplateFields(input, false);
  if (error) return { error };
  if (input.modes !== undefined && input.modes.length === 0) return { error: "empty_modes" };

  const recipeChanged = RECIPE_FIELDS.some(
    (field) => input[field] !== undefined && input[field] !== template[field],
  );

  Object.assign(template, input);
  template.updatedAt = Date.now();
  if (recipeChanged) template.version += 1;
  return template;
}
