export type Ratio = "1:1" | "4:5" | "9:16";
export type Resolution = "480p" | "768p";
export type Duration = 5 | 10;
export type Mode = "image" | "video";

export type TemplateCategory = "image" | "video";
export type TemplateTag = "trending" | "new" | "picture" | "video";

export interface Template {
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  tags: TemplateTag[];
  swatch: string; // placeholder gradient class, stands in for a licensed sample asset
  styles: string[];
  settings: string[];
  ratios: Ratio[];
  modes: Mode[];
  estWaitImageSec: number;
  estWaitVideoSec: number;
  disabled?: boolean;
}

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
  url?: string; // real generated media URL from the provider; absent in simulated/demo mode
  ratio: Ratio;
  resolution: Resolution;
  duration?: Duration;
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
