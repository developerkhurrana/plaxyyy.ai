export type Ratio = "1:1" | "4:5" | "9:16";
export type Resolution = "480p" | "768p";
export type Duration = 5 | 10;
export type Mode = "image" | "video";

export type TemplateCategory = "image" | "video";
export type TemplateTag = "trending" | "new" | "picture" | "video" | "free-trial";

export interface Template {
  id: string; // stable slug, e.g. "missionary-pov-8s"
  title: string;
  description: string;
  category: TemplateCategory;

  tags: TemplateTag[];
  disabled?: boolean;

  // Media. coverUrl is required for templates created through the admin API;
  // seed/legacy rows may still lack real art and fall back to `swatch`.
  coverUrl?: string;
  previewUrl?: string;
  swatch: string; // CSS gradient fallback while coverUrl loads, or when absent

  // Generation recipe (server-owned; never trust a client-sent prompt).
  prompt: string;
  promptLocked: boolean; // MVP: always true for admin-published templates

  // Non-template custom-studio flow only; unused once promptLocked is true.
  styles: string[];
  settings: string[];

  modes: Mode[];
  defaultMode: Mode;
  defaultRatio: Ratio;
  defaultResolution: Resolution;
  defaultDuration: Duration;
  allowedRatios: Ratio[];
  allowedResolutions: Resolution[];
  allowedDurations: Duration[];

  baseCostOverride?: number | null; // credits; null/undefined = use global computeCost()

  sortOrder: number; // lower = higher on Explore
  estWaitImageSec: number;
  estWaitVideoSec: number;
  createdAt: number;
  updatedAt: number;
  version: number; // bump when prompt/media changes
}

/** What `/api/templates` and `/api/templates/[id]` actually send — the locked
 * prompt never leaves the server; `startingCost` is computed server-side. */
export type PublicTemplate = Omit<Template, "prompt"> & { startingCost: number };

export type PrincipalKind = "guest" | "member";

export interface Principal {
  id: string;
  kind: PrincipalKind;
  email?: string;
  balance: number;
  trialAvailable: boolean;
  createdAt: number;
  claimedFromGuestId?: string;
}

export interface Quote {
  id: string;
  principalId: string;
  templateId?: string;
  mode: Mode;
  resolution: Resolution;
  duration: Duration;
  ratio: Ratio;
  cost: number;
  usesTrial: boolean;
  createdAt: number;
  expiresAt: number;
  prompt: string;
  sourceAssetId?: string;
}

export type JobStatus =
  | "queued"
  | "processing"
  | "checking"
  | "ready"
  | "rejected"
  | "failed";

export interface Job {
  id: string;
  principalId: string;
  quoteId: string;
  templateId?: string;
  mode: Mode;
  resolution: Resolution;
  duration: Duration;
  ratio: Ratio;
  cost: number;
  usedTrial: boolean;
  prompt: string;
  sourceAssetId?: string;
  status: JobStatus;
  failureReason?: string;
  resultAssetId?: string;
  providerTaskId?: string;
  providerModel?: string;
  /** Provider output awaiting content screening; never exposed to the owner. */
  pendingResultUrl?: string;
  dispatchStartedAt?: number;
  /** Classifier allowed the output; only the copy to storage is outstanding. */
  screenedOkAt?: number;
  /** When the job entered "checking" — bounds how long a result can be held. */
  checkingSince?: number;
  lastScreenAttemptAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type AssetKind = "image" | "video";

export interface Asset {
  id: string;
  principalId: string;
  sourceJobId: string;
  parentAssetId?: string;
  templateId?: string;
  kind: AssetKind;
  title: string;
  swatch: string;
  /** Short-lived signed URL (or the provider URL in local dev); absent in simulation mode. */
  url?: string;
  /** Object key in the private `media` bucket. Server-only. */
  storagePath?: string;
  /** Provider's own URL, used only when storage is not configured. Server-only. */
  providerUrl?: string;
  quarantined?: boolean;
  ratio: Ratio;
  resolution: Resolution;
  duration?: Duration;
  usedTrial?: boolean;
  createdAt: number;
  deletionAt?: number; // guest retention deadline
}

export type LedgerType =
  | "trial_grant"
  | "purchase_grant"
  | "hold"
  | "capture"
  | "release"
  | "admin_adjustment";

export interface LedgerEntry {
  id: string;
  principalId: string;
  type: LedgerType;
  amount: number; // positive = credit added, negative = credit removed
  reason: string;
  jobId?: string;
  orderId?: string;
  actor?: string;
  createdAt: number;
}

export type OrderStatus = "pending" | "paid" | "failed";

export interface Order {
  id: string;
  principalId: string;
  packCredits: number;
  amountInr: number;
  currency: string;
  provider: string;
  providerOrderId?: string;
  status: OrderStatus;
  createdAt: number;
  returnJobId?: string;
}

export interface Report {
  id: string;
  principalId: string;
  assetId?: string;
  reason: string;
  status: "open" | "reviewing" | "resolved";
  createdAt: number;
}

// --- Moderation ---------------------------------------------------------------
export type ModerationCategory =
  | "minor" // any person who appears under 18, or of ambiguous age, in a sexual context
  | "non_consent" // coercion, force, incapacitation
  | "real_person" // identifiable real individual / deepfake / impersonation
  | "photoreal_nudity" // PRD currently blocks photorealistic human nudity
  | "prohibited_act"; // bestiality, necrophilia, incest — banned by card-network rules

// One record per blocked prompt or output. `mediaUrl` is retained (admin-only)
// because suspected CSAM must be preserved for mandatory reporting, not deleted.
export interface ModerationEvent {
  id: string;
  principalId: string;
  jobId?: string;
  stage: "prompt" | "output" | "source_frame";
  category: ModerationCategory;
  source: "rules" | "classifier";
  /** Suspected minor: route to the urgent queue / legal reporting workflow. */
  urgent: boolean;
  mediaUrl?: string;
  /** Object key in the private `quarantine` bucket. */
  mediaPath?: string;
  prompt: string;
  status: "open" | "reviewing" | "resolved";
  createdAt: number;
}

// --- Admin RBAC -------------------------------------------------------------
// "support" is read-only (job lookup, reports, template visibility).
// "admin" additionally publishes/pauses templates and makes audited credit adjustments.
export type AdminRole = "support" | "admin";

export interface AdminAccount {
  id: string;
  email: string;
  role: AdminRole;
  passwordHash: string; // scrypt, format "salt:hash" (hex)
  createdAt: number;
}

export interface AdminSession {
  token: string;
  accountId: string;
  expiresAt: number;
  createdAt: number;
}
