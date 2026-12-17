import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type {
  AdminRole,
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
import { getDb, type Queryable } from "./db";
import { copyFromUrl, removeObject, signedUrl, signedUrls, storageEnabled } from "./storage";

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

export const SEED_TEMPLATES: Template[] = [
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

// --- Database bootstrap -------------------------------------------------------
// The schema lives in supabase/migrations. Seed data (templates, admin accounts)
// is inserted on first use and never overwrites existing rows.

const g = globalThis as unknown as { __pxxStoreReady?: Promise<void> };

async function seed(): Promise<void> {
  const db = await getDb();
  for (const t of SEED_TEMPLATES) {
    await db.query(
      `insert into templates (id, data, disabled, sort_order, tags, created_at, updated_at)
       values ($1, $2::jsonb, $3, $4, $5, $6, $6)
       on conflict (id) do nothing`,
      [t.id, JSON.stringify(t), Boolean(t.disabled), t.sortOrder, t.tags, new Date(t.createdAt)],
    );
  }
  const [{ count }] = await db.query<{ count: number }>(
    "select count(*)::int as count from admin_accounts",
  );
  if (count === 0) {
    const owner = process.env.ADMIN_OWNER_EMAIL ?? "owner@plaxyyy.local";
    const support = process.env.ADMIN_SUPPORT_EMAIL ?? "support@plaxyyy.local";
    if (process.env.NODE_ENV === "production" && (!process.env.ADMIN_OWNER_PASSWORD || !process.env.ADMIN_SUPPORT_PASSWORD)) {
      throw new Error("Set ADMIN_OWNER_PASSWORD and ADMIN_SUPPORT_PASSWORD before the first production start.");
    }
    await seedAdminAccount(db, owner, process.env.ADMIN_OWNER_PASSWORD ?? "change-me-owner", "admin");
    await seedAdminAccount(db, support, process.env.ADMIN_SUPPORT_PASSWORD ?? "change-me-support", "support");
  }
}

/** Awaited by every exported function before touching the database. */
async function ready(): Promise<Queryable & { tx: Awaited<ReturnType<typeof getDb>>["tx"] }> {
  if (!g.__pxxStoreReady) {
    g.__pxxStoreReady = seed().catch((err) => {
      g.__pxxStoreReady = undefined;
      throw err;
    });
  }
  await g.__pxxStoreReady;
  return getDb();
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

const ms = (v: unknown): number => new Date(v as string | Date).getTime();
const msOpt = (v: unknown): number | undefined => (v == null ? undefined : ms(v));
const opt = <T>(v: T | null): T | undefined => (v == null ? undefined : v);

const TERMINAL: JobStatus[] = ["ready", "rejected", "failed"];
const isTerminal = (s: JobStatus) => TERMINAL.includes(s);

// --- Row mappers ----------------------------------------------------------------

type Row = Record<string, unknown>;

function toPrincipal(r: Row): Principal {
  return {
    id: r.id as string,
    kind: r.kind as Principal["kind"],
    email: opt(r.email as string | null),
    balance: r.balance as number,
    trialAvailable: r.trial_available as boolean,
    createdAt: ms(r.created_at),
    claimedFromGuestId: opt(r.claimed_from_guest_id as string | null),
  };
}

function toTemplate(r: Row): Template {
  const data = (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as Template;
  return { ...data, disabled: r.disabled as boolean };
}

function toQuote(r: Row): Quote {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    templateId: opt(r.template_id as string | null),
    mode: r.mode as Quote["mode"],
    resolution: r.resolution as Quote["resolution"],
    duration: r.duration as Quote["duration"],
    ratio: r.ratio as Quote["ratio"],
    cost: r.cost as number,
    usesTrial: r.uses_trial as boolean,
    createdAt: ms(r.created_at),
    expiresAt: ms(r.expires_at),
    prompt: r.prompt as string,
    sourceAssetId: opt(r.source_asset_id as string | null),
  };
}

function toJob(r: Row): Job {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    quoteId: r.quote_id as string,
    templateId: opt(r.template_id as string | null),
    mode: r.mode as Job["mode"],
    resolution: r.resolution as Job["resolution"],
    duration: r.duration as Job["duration"],
    ratio: r.ratio as Job["ratio"],
    cost: r.cost as number,
    usedTrial: r.used_trial as boolean,
    prompt: r.prompt as string,
    sourceAssetId: opt(r.source_asset_id as string | null),
    status: r.status as JobStatus,
    failureReason: opt(r.failure_reason as string | null),
    resultAssetId: opt(r.result_asset_id as string | null),
    providerTaskId: opt(r.provider_task_id as string | null),
    providerModel: opt(r.provider_model as string | null),
    dispatchStartedAt: msOpt(r.dispatch_started_at),
    pendingResultUrl: opt(r.pending_result_url as string | null),
    checkingSince: msOpt(r.checking_since),
    lastScreenAttemptAt: msOpt(r.last_screen_attempt_at),
    screenedOkAt: msOpt(r.screened_ok_at),
    createdAt: ms(r.created_at),
    updatedAt: ms(r.updated_at),
  };
}

function toAsset(r: Row): Asset {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    sourceJobId: r.source_job_id as string,
    parentAssetId: opt(r.parent_asset_id as string | null),
    templateId: opt(r.template_id as string | null),
    kind: r.kind as Asset["kind"],
    title: r.title as string,
    swatch: r.swatch as string,
    storagePath: opt(r.storage_path as string | null),
    providerUrl: opt(r.provider_url as string | null),
    ratio: r.ratio as Asset["ratio"],
    resolution: r.resolution as Asset["resolution"],
    duration: opt(r.duration as Asset["duration"] | null),
    usedTrial: r.used_trial as boolean,
    quarantined: r.quarantined as boolean,
    createdAt: ms(r.created_at),
    deletionAt: msOpt(r.deletion_at),
  };
}

function toLedger(r: Row): LedgerEntry {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    type: r.type as LedgerEntry["type"],
    amount: r.amount as number,
    reason: r.reason as string,
    jobId: opt(r.job_id as string | null),
    orderId: opt(r.order_id as string | null),
    actor: opt(r.actor as string | null),
    createdAt: ms(r.created_at),
  };
}

function toOrder(r: Row): Order {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    packCredits: r.pack_credits as number,
    amountInr: (r.amount_minor as number) / 100,
    currency: r.currency as string,
    provider: r.provider as string,
    providerOrderId: opt(r.provider_order_id as string | null),
    status: r.status as Order["status"],
    createdAt: ms(r.created_at),
    returnJobId: opt(r.return_job_id as string | null),
  };
}

function toReport(r: Row): Report {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    assetId: opt(r.asset_id as string | null),
    reason: r.reason as string,
    status: r.status as Report["status"],
    createdAt: ms(r.created_at),
  };
}

function toModerationEvent(r: Row): ModerationEvent {
  return {
    id: r.id as string,
    principalId: r.principal_id as string,
    jobId: opt(r.job_id as string | null),
    stage: r.stage as ModerationEvent["stage"],
    category: r.category as ModerationCategory,
    source: r.source as ModerationEvent["source"],
    urgent: r.urgent as boolean,
    mediaUrl: opt(r.media_url as string | null),
    mediaPath: opt(r.media_path as string | null),
    prompt: r.prompt as string,
    status: r.status as ModerationEvent["status"],
    createdAt: ms(r.created_at),
  };
}

async function insertLedger(
  q: Queryable,
  e: Omit<LedgerEntry, "id" | "createdAt">,
): Promise<void> {
  // The partial unique indexes make a repeated reserve/settle/grant a no-op.
  await q.query(
    `insert into ledger (id, principal_id, type, amount, reason, job_id, order_id, actor)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict do nothing`,
    [newId("ledg"), e.principalId, e.type, e.amount, e.reason, e.jobId ?? null, e.orderId ?? null, e.actor ?? null],
  );
}

// --- Admin accounts (RBAC) --------------------------------------------------
// Seeded from env on first start (ADMIN_OWNER_EMAIL/PASSWORD,
// ADMIN_SUPPORT_EMAIL/PASSWORD); local dev falls back to labelled defaults.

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

async function seedAdminAccount(q: Queryable, email: string, password: string, role: AdminRole) {
  await q.query(
    `insert into admin_accounts (id, email, role, password_hash) values ($1, $2, $3, $4)
     on conflict (email) do nothing`,
    [newId("admin"), email.toLowerCase(), role, hashPassword(password)],
  );
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function loginAdmin(
  email: string,
  password: string,
): Promise<{ token: string; role: AdminRole; email: string } | { error: "invalid_credentials" }> {
  const db = await ready();
  const [account] = await db.query<Row>("select * from admin_accounts where email = $1", [
    email.toLowerCase(),
  ]);
  if (!account || !verifyPassword(password, account.password_hash as string)) {
    return { error: "invalid_credentials" };
  }
  const token = randomBytes(32).toString("hex");
  await db.query(
    "insert into admin_sessions (token_hash, account_id, expires_at) values ($1, $2, $3)",
    [hashToken(token), account.id, new Date(Date.now() + SESSION_TTL_MS)],
  );
  return { token, role: account.role as AdminRole, email: account.email as string };
}

export async function logoutAdmin(token: string): Promise<void> {
  const db = await ready();
  await db.query("delete from admin_sessions where token_hash = $1", [hashToken(token)]);
}

export async function getAdminSession(
  token: string | undefined,
): Promise<{ email: string; role: AdminRole } | undefined> {
  if (!token) return undefined;
  const db = await ready();
  const [row] = await db.query<{ email: string; role: AdminRole; expires_at: Date }>(
    `select a.email, a.role, s.expires_at from admin_sessions s
     join admin_accounts a on a.id = s.account_id where s.token_hash = $1`,
    [hashToken(token)],
  );
  if (!row) return undefined;
  if (ms(row.expires_at) < Date.now()) {
    await db.query("delete from admin_sessions where token_hash = $1", [hashToken(token)]);
    return undefined;
  }
  return { email: row.email, role: row.role };
}

// --- Principals ---------------------------------------------------------

async function upsertGuest(q: Queryable, id: string): Promise<Principal> {
  const [row] = await q.query<Row>(
    `insert into principals (id, kind) values ($1, 'guest')
     on conflict (id) do update set id = excluded.id
     returning *`,
    [id],
  );
  return toPrincipal(row);
}

export async function getOrCreateGuest(id: string): Promise<Principal> {
  return upsertGuest(await ready(), id);
}

export async function getPrincipal(id: string): Promise<Principal | undefined> {
  const db = await ready();
  const [row] = await db.query<Row>("select * from principals where id = $1", [id]);
  return row ? toPrincipal(row) : undefined;
}

export async function claimGuest(guestId: string, email: string): Promise<Principal> {
  const db = await ready();
  await upsertGuest(db, guestId);
  const [row] = await db.query<Row>(
    `update principals set kind = 'member', email = $2, claimed_from_guest_id = id
     where id = $1 and kind = 'guest' returning *`,
    [guestId, email],
  );
  return row ? toPrincipal(row) : (await getPrincipal(guestId))!; // already claimed: idempotent
}

export async function adjustCredits(
  principalId: string,
  amount: number,
  reason: string,
  actor: string,
): Promise<LedgerEntry | { error: "not_found" | "would_go_negative" }> {
  if (!Number.isInteger(amount) || amount === 0) return { error: "would_go_negative" };
  const db = await ready();
  return db.tx(async (q) => {
    const [p] = await q.query<Row>("select balance from principals where id = $1 for update", [
      principalId,
    ]);
    if (!p) return { error: "not_found" as const };
    if ((p.balance as number) + amount < 0) return { error: "would_go_negative" as const };
    await q.query("update principals set balance = balance + $2 where id = $1", [principalId, amount]);
    const [row] = await q.query<Row>(
      `insert into ledger (id, principal_id, type, amount, reason, actor)
       values ($1, $2, 'admin_adjustment', $3, $4, $5) returning *`,
      [newId("ledg"), principalId, amount, reason, actor],
    );
    return toLedger(row);
  });
}

export async function listLedger(principalId: string): Promise<LedgerEntry[]> {
  const db = await ready();
  const rows = await db.query<Row>(
    "select * from ledger where principal_id = $1 order by created_at desc limit 200",
    [principalId],
  );
  return rows.map(toLedger);
}

// --- Templates & likes ----------------------------------------------------

export async function listTemplates(filter?: string): Promise<Template[]> {
  const db = await ready();
  const tag = !filter || filter === "all" ? null : filter;
  const rows = await db.query<Row>(
    `select * from templates
     where not disabled and ($1::text is null or $1::text = any(tags))
     order by sort_order, id`,
    [tag],
  );
  return rows.map(toTemplate);
}

async function getTemplateQ(q: Queryable, id: string): Promise<Template | undefined> {
  const [row] = await q.query<Row>("select * from templates where id = $1", [id]);
  return row ? toTemplate(row) : undefined;
}

export async function getTemplate(id: string): Promise<Template | undefined> {
  return getTemplateQ(await ready(), id);
}

export async function getPublishedTemplate(id: string): Promise<Template | undefined> {
  const t = await getTemplate(id);
  return t && !t.disabled ? t : undefined;
}

export async function isLiked(principalId: string, templateId: string): Promise<boolean> {
  const db = await ready();
  const rows = await db.query(
    "select 1 from likes where principal_id = $1 and template_id = $2",
    [principalId, templateId],
  );
  return rows.length > 0;
}

/** Returns the new liked state. Unknown templates are never liked. */
export async function toggleLike(principalId: string, templateId: string): Promise<boolean> {
  const db = await ready();
  return db.tx(async (q) => {
    await upsertGuest(q, principalId);
    const removed = await q.query(
      "delete from likes where principal_id = $1 and template_id = $2 returning 1",
      [principalId, templateId],
    );
    if (removed.length > 0) return false;
    const added = await q.query(
      `insert into likes (principal_id, template_id)
       select $1, id from templates where id = $2
       on conflict do nothing returning 1`,
      [principalId, templateId],
    );
    return added.length > 0;
  });
}

export async function listLikedTemplates(principalId: string): Promise<Template[]> {
  const db = await ready();
  const rows = await db.query<Row>(
    `select t.* from likes l join templates t on t.id = l.template_id
     where l.principal_id = $1 and not t.disabled
     order by t.sort_order, t.id`,
    [principalId],
  );
  return rows.map(toTemplate);
}

// --- Quotes -----------------------------------------------------------

export async function createQuote(input: {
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
}): Promise<Quote> {
  const db = await ready();
  const principal = await upsertGuest(db, input.principalId);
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
  const [row] = await db.query<Row>(
    `insert into quotes (id, principal_id, template_id, mode, resolution, duration, ratio, cost,
                         uses_trial, prompt, source_asset_id, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning *`,
    [
      newId("quo"),
      input.principalId,
      input.templateId ?? null,
      input.mode,
      input.resolution,
      input.duration,
      input.ratio,
      cost,
      usesTrial,
      input.prompt,
      input.sourceAssetId ?? null,
      new Date(Date.now() + QUOTE_TTL_MS),
    ],
  );
  return toQuote(row);
}

export async function getQuote(id: string): Promise<Quote | undefined> {
  const db = await ready();
  const [row] = await db.query<Row>("select * from quotes where id = $1", [id]);
  return row ? toQuote(row) : undefined;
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

async function loadJob(q: Queryable, id: string): Promise<Job | undefined> {
  const [row] = await q.query<Row>("select * from jobs where id = $1", [id]);
  return row ? toJob(row) : undefined;
}

export async function countActiveJobs(principalId: string): Promise<number> {
  const db = await ready();
  const rows = await db.query<Row>(
    "select * from jobs where principal_id = $1 and status in ('queued', 'processing', 'checking')",
    [principalId],
  );
  const resolved = await Promise.all(rows.map((r) => refreshJob(toJob(r))));
  return resolved.filter((j) => !isTerminal(j.status)).length;
}

export type CreateJobError =
  | { code: "quote_expired" }
  | { code: "quote_not_found" }
  | { code: "quote_used" }
  | { code: "insufficient_funds"; deficit: number }
  | { code: "rate_limited" }
  | { code: "screening_unavailable" };

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "23505";
}

export async function createJob(
  principalId: string,
  quoteId: string,
  idempotencyKey?: string,
): Promise<{ job: Job } | { error: CreateJobError }> {
  const db = await ready();

  const findByKey = async () => {
    if (!idempotencyKey) return undefined;
    const [row] = await db.query<Row>(
      "select * from jobs where principal_id = $1 and idempotency_key = $2",
      [principalId, idempotencyKey],
    );
    return row ? toJob(row) : undefined;
  };
  const existing = await findByKey();
  if (existing) return { job: await refreshJob(existing) };

  // Fail closed: never spend provider credits on output we could not screen.
  if (providerEnabled() && !outputScreeningReady()) {
    return { error: { code: "screening_unavailable" } };
  }

  // Settle anything that has finished so it doesn't count against the limit.
  await countActiveJobs(principalId);

  let result: { job: Job } | { error: CreateJobError };
  try {
    result = await db.tx(async (q) => {
      // Locking the principal row serialises concurrent submissions per user,
      // so the active-job limit and the balance check can't both be raced.
      await upsertGuest(q, principalId);
      const [p] = await q.query<Row>("select * from principals where id = $1 for update", [principalId]);
      const principal = toPrincipal(p);

      // Re-check under the lock: a concurrent submit with the same key may
      // have committed while we waited, and it owns this quote now.
      if (idempotencyKey) {
        const [dup] = await q.query<Row>(
          "select * from jobs where principal_id = $1 and idempotency_key = $2",
          [principalId, idempotencyKey],
        );
        if (dup) return { job: toJob(dup) };
      }

      const [qr] = await q.query<Row>(
        "select * from quotes where id = $1 and principal_id = $2 for update",
        [quoteId, principalId],
      );
      if (!qr) {
        const used = await q.query("select 1 from jobs where quote_id = $1 and principal_id = $2", [
          quoteId,
          principalId,
        ]);
        return { error: { code: used.length ? "quote_used" : "quote_not_found" } as CreateJobError };
      }
      const quote = toQuote(qr);
      if (quote.expiresAt < Date.now()) return { error: { code: "quote_expired" } as CreateJobError };

      const [{ active }] = await q.query<{ active: number }>(
        `select count(*)::int as active from jobs
         where principal_id = $1 and status in ('queued', 'processing', 'checking')`,
        [principalId],
      );
      if (active >= MAX_ACTIVE_JOBS[principal.kind]) {
        return { error: { code: "rate_limited" } as CreateJobError };
      }

      const jobId = newId("job");
      // Reserve: deduct balance (or consume trial). Logged even when the trial
      // makes this free, so the account history shows a first free generation.
      if (quote.usesTrial) {
        const took = await q.query(
          "update principals set trial_available = false where id = $1 and trial_available returning 1",
          [principalId],
        );
        if (took.length === 0) return { error: { code: "quote_expired" } as CreateJobError };
      } else if (quote.cost > 0) {
        const took = await q.query(
          "update principals set balance = balance - $2 where id = $1 and balance >= $2 returning 1",
          [principalId, quote.cost],
        );
        if (took.length === 0) {
          return {
            error: { code: "insufficient_funds", deficit: quote.cost - principal.balance } as CreateJobError,
          };
        }
      }

      const [jr] = await q.query<Row>(
        `insert into jobs (id, principal_id, quote_id, idempotency_key, template_id, mode, resolution,
                           duration, ratio, cost, used_trial, prompt, source_asset_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'queued') returning *`,
        [
          jobId,
          principalId,
          quote.id,
          idempotencyKey ?? null,
          quote.templateId ?? null,
          quote.mode,
          quote.resolution,
          quote.duration,
          quote.ratio,
          quote.cost,
          quote.usesTrial,
          quote.prompt,
          quote.sourceAssetId ?? null,
        ],
      );
      await q.query("delete from quotes where id = $1", [quote.id]);
      if (quote.usesTrial) {
        await insertLedger(q, { principalId, type: "trial_grant", amount: 0, reason: "Free trial used for job", jobId });
      } else if (quote.cost > 0) {
        await insertLedger(q, { principalId, type: "hold", amount: -quote.cost, reason: "Credits reserved for job", jobId });
      }
      return { job: toJob(jr) };
    });
  } catch (err) {
    // Same idempotency key submitted twice at once: the loser returns the winner's job.
    if (isUniqueViolation(err)) {
      const winner = await findByKey();
      if (winner) return { job: winner };
    }
    throw err;
  }

  if ("job" in result && providerEnabled()) {
    // Fire-and-forget. If this process dies first, refreshJob re-dispatches a
    // job left in "queued" (see DISPATCH_STALE_MS).
    void dispatchToProvider(result.job).catch((err) => {
      console.error("[spicyapi] unexpected dispatch failure", result.job.id, err);
    });
  }
  return result;
}

// --- SpicyAPI provider wiring -----------------------------------------------
// When SPICYAPI_API_KEY is unset, jobs fall back to the time-based simulation
// below (tickJob) so the app keeps working without a provider account.

function providerEnabled(): boolean {
  return Boolean(process.env.SPICYAPI_API_KEY);
}

const DISPATCH_STALE_MS = 3 * 60_000;

/** A URL the provider can fetch for an existing asset (signed for an hour). */
async function providerFetchableUrl(asset: Asset): Promise<string | undefined> {
  if (asset.storagePath) return signedUrl("media", asset.storagePath, { ttlSec: 60 * 60 });
  return asset.providerUrl;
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
    await recordModerationEvent({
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
  const sourceAsset = job.sourceAssetId ? await getAsset(job.sourceAssetId) : undefined;
  if (job.sourceAssetId && (!sourceAsset || sourceAsset.principalId !== job.principalId || sourceAsset.quarantined)) {
    throw new Error("Source asset is not available to this job.");
  }
  const sourceUrl = sourceAsset ? await providerFetchableUrl(sourceAsset) : undefined;
  if (sourceAsset && !sourceUrl) throw new Error("Source asset has no generated file to reuse.");

  if (job.mode === "image") {
    return sourceUrl
      ? editImageTask({ prompt: job.prompt, imageUrls: [sourceUrl] }, job.id)
      : createImageTask({ prompt: job.prompt, aspectRatio: job.ratio }, job.id);
  }

  const imageUrl = sourceUrl ?? (await generateOpeningFrame(job));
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
  const db = await ready();
  // Claim the dispatch so concurrent pollers / instances don't double-submit.
  const claimed = await db.query(
    `update jobs set dispatch_started_at = now(), updated_at = now()
     where id = $1 and status = 'queued' and provider_task_id is null
       and (dispatch_started_at is null or dispatch_started_at < $2)
     returning 1`,
    [job.id, new Date(Date.now() - DISPATCH_STALE_MS)],
  );
  if (claimed.length === 0) return;

  if (!outputScreeningReady()) {
    await settleJob(job.id, "failed", { reason: SCREENING_OFFLINE_REASON });
    return;
  }
  try {
    const task = await createProviderTask(job);
    await db.query(
      `update jobs set provider_task_id = $2, provider_model = $3, status = 'processing', updated_at = now()
       where id = $1 and status = 'queued'`,
      [job.id, task.id, task.model],
    );
  } catch (err) {
    if (err instanceof ScreeningBlockedError) {
      await settleJob(job.id, "rejected");
      return;
    }
    if (err instanceof ScreeningUnavailableError) {
      await settleJob(job.id, "failed", { reason: SCREENING_OFFLINE_REASON });
      return;
    }
    console.error("[spicyapi] dispatch failed", job.id, err);
    await settleJob(job.id, "failed");
  }
}

// --- Output screening -------------------------------------------------------
// A completed provider task moves to "checking" and its URL is parked on the job
// (pending_result_url) — no asset exists, so the owner cannot reach it. It is
// released only once the classifier allows it AND it has been copied into the
// private media bucket. While the classifier is unavailable the result is held
// and retried; after SCREEN_HOLD_MS it is discarded and refunded.

const SCREEN_RETRY_MS = 30_000;
const SCREEN_HOLD_MS = 30 * 60_000;

async function screenHeldResult(job: Job): Promise<void> {
  const url = job.pendingResultUrl;
  if (!url) return;
  const heldTooLong = () => Date.now() - (job.checkingSince ?? Date.now()) >= SCREEN_HOLD_MS;

  if (!job.screenedOkAt) {
    const verdict = await screenOutput(job.mode, url);
    if (verdict.verdict === "block") {
      await recordModerationEvent({
        principalId: job.principalId,
        jobId: job.id,
        stage: "output",
        category: verdict.category,
        source: verdict.source,
        mediaUrl: url,
        prompt: job.prompt,
      });
      await settleJob(job.id, "rejected");
      return;
    }
    if (verdict.verdict === "unavailable") {
      console.warn("[moderation] holding result", job.id, verdict.reason);
      if (heldTooLong()) await settleJob(job.id, "failed", { reason: SCREENING_OFFLINE_REASON });
      return;
    }
    const db = await ready();
    await db.query("update jobs set screened_ok_at = now() where id = $1", [job.id]);
  }

  // Allowed: copy into private storage before the owner can see it.
  let storagePath: string | undefined;
  if (storageEnabled()) {
    try {
      storagePath = await copyFromUrl("media", `${job.principalId}/${job.id}`, url);
    } catch (err) {
      console.error("[storage] copy failed; will retry", job.id, (err as Error).message);
      if (heldTooLong()) {
        await settleJob(job.id, "failed", {
          reason: "We couldn't save this result. Your credits were returned.",
        });
      }
      return;
    }
  }
  await settleJob(job.id, "ready", { storagePath, providerUrl: storagePath ? undefined : url });
}

/** Claims and runs a screening attempt, at most once per SCREEN_RETRY_MS across all instances. */
async function runScreening(job: Job): Promise<Job> {
  const db = await ready();
  const [claimed] = await db.query<Row>(
    `update jobs set last_screen_attempt_at = now()
     where id = $1 and status = 'checking'
       and (last_screen_attempt_at is null or last_screen_attempt_at < $2)
     returning *`,
    [job.id, new Date(Date.now() - SCREEN_RETRY_MS)],
  );
  if (claimed) await screenHeldResult(toJob(claimed));
  return (await loadJob(db, job.id)) ?? job;
}

/** Refreshes a job's status, from the real provider when configured, else the simulation. */
async function refreshJob(job: Job): Promise<Job> {
  if (isTerminal(job.status)) return job;
  if (!providerEnabled()) return tickJob(job);
  if (job.status === "checking" && job.pendingResultUrl) return runScreening(job);
  if (!job.providerTaskId) {
    if (
      job.status === "queued" &&
      (!job.dispatchStartedAt || Date.now() - job.dispatchStartedAt > DISPATCH_STALE_MS)
    ) {
      void dispatchToProvider(job).catch((err) =>
        console.error("[spicyapi] re-dispatch failed", job.id, err),
      );
    }
    return job;
  }

  const db = await ready();
  try {
    const task = await getProviderTask(job.providerTaskId);
    if (task.state === "completed") {
      const url = task.output?.[0]?.url;
      if (!url) return (await settleJob(job.id, "failed")) ?? job;
      await db.query(
        `update jobs set status = 'checking', pending_result_url = $2, checking_since = now(), updated_at = now()
         where id = $1 and status in ('queued', 'processing')`,
        [job.id, url],
      );
      const checking = await loadJob(db, job.id);
      return checking ? runScreening(checking) : job;
    } else if (task.state === "failed" || task.state === "expired") {
      return (await settleJob(job.id, "failed")) ?? job;
    } else if (job.status !== "processing") {
      await db.query(
        "update jobs set status = 'processing', updated_at = now() where id = $1 and status = 'queued'",
        [job.id],
      );
      return (await loadJob(db, job.id)) ?? job;
    }
  } catch (err) {
    // Transient network/API error: leave status as-is, the next poll retries.
    console.error("[spicyapi] status poll failed", job.id, err);
  }
  return job;
}

/**
 * Moves a job to a terminal state exactly once (the conditional UPDATE is the
 * guard) and, in the same transaction, creates the asset or refunds the hold.
 */
async function settleJob(
  jobId: string,
  outcome: "ready" | "rejected" | "failed",
  opts: { storagePath?: string; providerUrl?: string; reason?: string } = {},
): Promise<Job | undefined> {
  const db = await ready();
  const failureReason =
    outcome === "ready"
      ? null
      : opts.reason ??
        (outcome === "rejected"
          ? "This result didn't pass content screening. Your credits were returned."
          : "The generation provider failed to deliver. Your credits were returned.");

  return db.tx(async (q) => {
    const [row] = await q.query<Row>(
      `update jobs set status = $2, failure_reason = $3, pending_result_url = null, updated_at = now()
       where id = $1 and status in ('queued', 'processing', 'checking') returning *`,
      [jobId, outcome, failureReason],
    );
    if (!row) return loadJob(q, jobId); // already settled
    const job = toJob(row);

    if (outcome === "ready") {
      const template = job.templateId ? await getTemplateQ(q, job.templateId) : undefined;
      const [p] = await q.query<Row>("select kind from principals where id = $1", [job.principalId]);
      const assetId = newId("asset");
      await q.query(
        `insert into assets (id, principal_id, source_job_id, parent_asset_id, template_id, kind, title, swatch,
                             storage_path, provider_url, ratio, resolution, duration, used_trial, deletion_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          assetId,
          job.principalId,
          job.id,
          job.sourceAssetId ?? null,
          job.templateId ?? null,
          job.mode,
          template ? `From ${template.title}` : job.templateId ? "From template" : "Custom creation",
          template?.swatch ?? "from-slate-500 to-slate-700",
          opts.storagePath ?? null,
          opts.providerUrl ?? null,
          job.ratio,
          job.resolution,
          job.mode === "video" ? job.duration : null,
          job.usedTrial,
          p?.kind === "guest" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
        ],
      );
      const [done] = await q.query<Row>(
        "update jobs set result_asset_id = $2 where id = $1 returning *",
        [job.id, assetId],
      );
      if (job.cost > 0 || job.usedTrial) {
        await insertLedger(q, {
          principalId: job.principalId,
          type: "capture",
          amount: 0,
          reason: job.usedTrial ? "Free trial delivered — no charge" : "Reservation captured on delivery",
          jobId: job.id,
        });
      }
      return toJob(done);
    }

    // rejected or failed: release the reservation
    const releaseReason =
      outcome === "rejected" ? "Released after screening rejection" : "Released after provider failure";
    if (job.usedTrial) {
      await q.query("update principals set trial_available = true where id = $1", [job.principalId]);
      await insertLedger(q, {
        principalId: job.principalId,
        type: "release",
        amount: 0,
        reason: `${releaseReason} — free trial restored`,
        jobId: job.id,
      });
    } else if (job.cost > 0) {
      await q.query("update principals set balance = balance + $2 where id = $1", [job.principalId, job.cost]);
      await insertLedger(q, {
        principalId: job.principalId,
        type: "release",
        amount: job.cost,
        reason: releaseReason,
        jobId: job.id,
      });
    }
    return job;
  });
}

/** Simulation mode only: advances a job through its phases by elapsed time. */
export async function tickJob(job: Job): Promise<Job> {
  if (isTerminal(job.status)) return job;
  const phase = PHASES[phaseKeyFor(job)];
  const elapsed = Date.now() - job.createdAt;
  if (elapsed >= phase.queued + phase.processing + phase.checking) {
    return (await settleJob(job.id, hashOutcome(job.id))) ?? job;
  }
  let status: JobStatus = "queued";
  if (elapsed >= phase.queued + phase.processing) status = "checking";
  else if (elapsed >= phase.queued) status = "processing";
  if (job.status !== status) {
    const db = await ready();
    const [row] = await db.query<Row>(
      `update jobs set status = $2, updated_at = now()
       where id = $1 and status in ('queued', 'processing', 'checking') returning *`,
      [job.id, status],
    );
    if (row) return toJob(row);
  }
  return job;
}

/**
 * What a job's owner may see. Strips the unscreened provider URL and screening
 * bookkeeping — returning the raw Job would leak held output before release.
 */
export function toPublicJob(
  job: Job,
): Omit<Job, "pendingResultUrl" | "lastScreenAttemptAt" | "screenedOkAt" | "dispatchStartedAt"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pendingResultUrl, lastScreenAttemptAt, screenedOkAt, dispatchStartedAt, ...rest } = job;
  return rest;
}

export async function getJob(id: string): Promise<Job | undefined> {
  const job = await loadJob(await ready(), id);
  if (!job) return undefined;
  return refreshJob(job);
}

export async function listJobs(principalId: string): Promise<Job[]> {
  const db = await ready();
  const rows = await db.query<Row>(
    "select * from jobs where principal_id = $1 order by created_at desc limit 100",
    [principalId],
  );
  return Promise.all(rows.map((r) => refreshJob(toJob(r))));
}

export function retryJob(jobId: string): void {
  // A retry is a fresh user action: the old job stays as a historical record,
  // callers create a brand-new quote + job rather than mutating this one.
  void jobId;
}

// --- Assets ---------------------------------------------------------------
// `url` is filled with a short-lived signed link at read time; storagePath and
// providerUrl are server-only and stripped by toPublicAsset().

async function withUrls(assets: Asset[]): Promise<Asset[]> {
  const paths = assets.flatMap((a) => (a.storagePath ? [a.storagePath] : []));
  let signed = new Map<string, string>();
  if (paths.length) {
    try {
      signed = await signedUrls("media", paths);
    } catch (err) {
      console.error("[storage] batch signing failed", (err as Error).message);
    }
  }
  return assets.map((a) => ({
    ...a,
    url: a.storagePath ? signed.get(a.storagePath) : a.providerUrl,
  }));
}

export function toPublicAsset(asset: Asset): Omit<Asset, "storagePath" | "providerUrl"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { storagePath, providerUrl, ...rest } = asset;
  return rest;
}

export async function listAssets(principalId: string, kind?: Asset["kind"]): Promise<Asset[]> {
  const db = await ready();
  const rows = await db.query<Row>(
    `select * from assets
     where principal_id = $1 and not quarantined and ($2::text is null or kind = $2::text)
       and (deletion_at is null or deletion_at > now())
     order by created_at desc limit 200`,
    [principalId, kind ?? null],
  );
  return withUrls(rows.map(toAsset));
}

/** Raw asset, without a signed URL. Callers must check ownership. */
export async function getAsset(id: string): Promise<Asset | undefined> {
  const db = await ready();
  const [row] = await db.query<Row>("select * from assets where id = $1", [id]);
  return row ? toAsset(row) : undefined;
}

/** The asset with a fresh signed URL, or undefined if missing, not owned or quarantined. */
export async function getOwnedAsset(id: string, principalId: string): Promise<Asset | undefined> {
  const asset = await getAsset(id);
  if (!asset || asset.principalId !== principalId || asset.quarantined) return undefined;
  if (asset.deletionAt && asset.deletionAt <= Date.now()) return undefined;
  return (await withUrls([asset]))[0];
}

/** A download link with Content-Disposition set, valid for a few minutes. */
export async function assetDownloadUrl(asset: Asset): Promise<string | undefined> {
  if (asset.storagePath) {
    const name = `plaxyyy-${asset.id}.${asset.storagePath.split(".").pop()}`;
    return signedUrl("media", asset.storagePath, { download: name, ttlSec: 5 * 60 });
  }
  return asset.providerUrl;
}

export async function deleteAsset(id: string, principalId: string): Promise<boolean> {
  const db = await ready();
  const asset = await getAsset(id);
  if (!asset) return true; // idempotent
  if (asset.principalId !== principalId) return false;
  await db.query("delete from assets where id = $1 and principal_id = $2", [id, principalId]);
  if (asset.storagePath) {
    await removeObject("media", asset.storagePath).catch((err) =>
      console.error("[storage] delete failed", id, (err as Error).message),
    );
  }
  return true;
}

// --- Orders / checkout ----------------------------------------------------

export async function createOrder(input: {
  principalId: string;
  packCredits: number;
  amountInr: number;
  provider: string;
  returnJobId?: string;
}): Promise<Order> {
  const db = await ready();
  const [row] = await db.query<Row>(
    `insert into orders (id, principal_id, pack_credits, amount_minor, currency, provider, status, return_job_id)
     values ($1, $2, $3, $4, 'INR', $5, 'pending', $6) returning *`,
    [
      newId("ord"),
      input.principalId,
      input.packCredits,
      Math.round(input.amountInr * 100),
      input.provider,
      input.returnJobId ?? null,
    ],
  );
  return toOrder(row);
}

export async function setOrderProviderRef(orderId: string, providerOrderId: string): Promise<void> {
  const db = await ready();
  await db.query("update orders set provider_order_id = $2 where id = $1", [orderId, providerOrderId]);
}

export async function getOrder(id: string): Promise<Order | undefined> {
  const db = await ready();
  const [row] = await db.query<Row>("select * from orders where id = $1", [id]);
  return row ? toOrder(row) : undefined;
}

/**
 * Applies a verified processor event. Idempotent per (provider, eventId), grants
 * credits at most once per order, and refuses an amount/currency mismatch.
 */
export async function settlePaymentEvent(event: {
  provider: string;
  eventId: string;
  orderId: string;
  status: "paid" | "failed";
  amountMinor: number;
  currency: string;
}): Promise<{ ok: true; duplicate?: boolean } | { ok: false; reason: string }> {
  const db = await ready();
  return db.tx(async (q) => {
    const [o] = await q.query<Row>("select * from orders where id = $1 for update", [event.orderId]);
    if (!o) return { ok: false as const, reason: "unknown_order" };
    const order = toOrder(o);
    if (order.provider !== event.provider) return { ok: false as const, reason: "provider_mismatch" };
    if (
      event.status === "paid" &&
      (event.amountMinor !== (o.amount_minor as number) || event.currency !== order.currency)
    ) {
      console.error("[payments] amount/currency mismatch", order.id, event.eventId);
      return { ok: false as const, reason: "amount_mismatch" };
    }
    const fresh = await q.query(
      `insert into payment_events (provider, event_id, order_id) values ($1, $2, $3)
       on conflict do nothing returning 1`,
      [event.provider, event.eventId, order.id],
    );
    if (fresh.length === 0) return { ok: true as const, duplicate: true };

    if (event.status === "failed") {
      await q.query("update orders set status = 'failed' where id = $1 and status = 'pending'", [order.id]);
      return { ok: true as const };
    }
    const paid = await q.query(
      "update orders set status = 'paid', paid_at = now() where id = $1 and status <> 'paid' returning 1",
      [order.id],
    );
    if (paid.length === 0) return { ok: true as const, duplicate: true }; // single grant per order
    await q.query("update principals set balance = balance + $2 where id = $1", [
      order.principalId,
      order.packCredits,
    ]);
    await insertLedger(q, {
      principalId: order.principalId,
      type: "purchase_grant",
      amount: order.packCredits,
      reason: `Pack purchase settled (order ${order.id})`,
      orderId: order.id,
    });
    return { ok: true as const };
  });
}

// --- Reports / admin --------------------------------------------------------

export async function reportAsset(principalId: string, assetId: string, reason: string): Promise<Report> {
  const db = await ready();
  await upsertGuest(db, principalId);
  const [row] = await db.query<Row>(
    "insert into reports (id, principal_id, asset_id, reason) values ($1, $2, $3, $4) returning *",
    [newId("rep"), principalId, assetId, reason],
  );
  return toReport(row);
}

// --- Moderation events -------------------------------------------------------

export async function recordModerationEvent(input: {
  principalId: string;
  jobId?: string;
  stage: ModerationEvent["stage"];
  category: ModerationCategory;
  source: ModerationEvent["source"];
  mediaUrl?: string;
  prompt: string;
}): Promise<ModerationEvent> {
  const db = await ready();
  const id = newId("mod");
  // Write the record first: evidence must exist even if the copy below fails.
  const [row] = await db.query<Row>(
    `insert into moderation_events (id, principal_id, job_id, stage, category, source, urgent, media_url, prompt)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
    [
      id,
      input.principalId,
      input.jobId ?? null,
      input.stage,
      input.category,
      input.source,
      input.category === "minor",
      input.mediaUrl ?? null,
      input.prompt,
    ],
  );
  let event = toModerationEvent(row);
  if (event.urgent) {
    // Placeholder for the real escalation (pager / legal reporting workflow).
    console.error("[moderation] URGENT suspected-minor block", event.id, event.stage);
  }
  if (input.mediaUrl && storageEnabled()) {
    try {
      const mediaPath = await copyFromUrl("quarantine", `${input.principalId}/${id}`, input.mediaUrl);
      const [updated] = await db.query<Row>(
        "update moderation_events set media_path = $2 where id = $1 returning *",
        [id, mediaPath],
      );
      event = toModerationEvent(updated);
    } catch (err) {
      console.error("[storage] quarantine copy failed", id, (err as Error).message);
    }
  }
  return event;
}

/** Urgent first, then newest first. */
export async function listModerationEvents(): Promise<ModerationEvent[]> {
  const db = await ready();
  const rows = await db.query<Row>(
    "select * from moderation_events order by urgent desc, created_at desc limit 500",
  );
  return rows.map(toModerationEvent);
}

export async function listReports(): Promise<Report[]> {
  const db = await ready();
  const rows = await db.query<Row>("select * from reports order by created_at desc limit 500");
  return rows.map(toReport);
}

export async function listAllJobsForAdmin(): Promise<Job[]> {
  const db = await ready();
  const rows = await db.query<Row>("select * from jobs order by created_at desc limit 200");
  return Promise.all(rows.map((r) => refreshJob(toJob(r))));
}

export async function listAllTemplatesForAdmin(): Promise<Template[]> {
  const db = await ready();
  const rows = await db.query<Row>("select * from templates order by sort_order, id");
  return rows.map(toTemplate);
}

export async function setTemplateDisabled(id: string, disabled: boolean): Promise<Template | undefined> {
  const db = await ready();
  const [row] = await db.query<Row>(
    `update templates set disabled = $2, data = jsonb_set(data, '{disabled}', to_jsonb($2::boolean)),
            updated_at = now()
     where id = $1 returning *`,
    [id, disabled],
  );
  return row ? toTemplate(row) : undefined;
}

async function writeTemplate(q: Queryable, t: Template): Promise<void> {
  await q.query(
    `insert into templates (id, data, disabled, sort_order, tags, created_at, updated_at)
     values ($1, $2::jsonb, $3, $4, $5, $6, $7)
     on conflict (id) do update set data = excluded.data, disabled = excluded.disabled,
       sort_order = excluded.sort_order, tags = excluded.tags, updated_at = excluded.updated_at`,
    [t.id, JSON.stringify(t), Boolean(t.disabled), t.sortOrder, t.tags, new Date(t.createdAt), new Date(t.updatedAt)],
  );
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

export async function createTemplate(input: TemplateCreateInput): Promise<Template | { error: string }> {
  const error = validateTemplateFields(input, true);
  if (error) return { error };

  const modes = input.modes ?? (input.category === "video" ? ["image", "video"] : ["image"]);
  if (modes.length === 0) return { error: "empty_modes" };

  const db = await ready();
  return db.tx(async (q) => {
    if (await getTemplateQ(q, input.id)) return { error: "id_taken" };
    const [{ max }] = await q.query<{ max: number }>(
      "select coalesce(max(sort_order), 0)::int as max from templates",
    );
    const now = Date.now();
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
      sortOrder: max + 1,
      estWaitImageSec: input.estWaitImageSec ?? 60,
      estWaitVideoSec: input.estWaitVideoSec ?? 240,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await writeTemplate(q, template);
    return template;
  });
}

const RECIPE_FIELDS = ["prompt", "coverUrl", "previewUrl"] as const;

export async function updateTemplate(
  id: string,
  input: TemplateUpdateInput,
): Promise<Template | { error: string }> {
  const error = validateTemplateFields(input, false);
  if (error) return { error };
  if (input.modes !== undefined && input.modes.length === 0) return { error: "empty_modes" };

  const db = await ready();
  return db.tx(async (q) => {
    const [row] = await q.query<Row>("select * from templates where id = $1 for update", [id]);
    if (!row) return { error: "not_found" };
    const template = toTemplate(row);
    const recipeChanged = RECIPE_FIELDS.some(
      (field) => input[field] !== undefined && input[field] !== template[field],
    );
    Object.assign(template, input);
    template.updatedAt = Date.now();
    if (recipeChanged) template.version += 1;
    await writeTemplate(q, template);
    return template;
  });
}
