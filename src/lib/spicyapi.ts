/**
 * Server-only client for SpicyAPI (https://spicyapi.ai), the pilot provider named in
 * the PRD for Qwen Image 2.1 Turbo (image) and P-Video 2 Pro (image-to-video).
 *
 * Never import this module from client components — it reads SPICYAPI_API_KEY and
 * sends the bearer token on every request. Field names/endpoints below are taken from
 * https://docs.spicyapi.ai/docs and the individual model pages; re-verify against the
 * live OpenAPI spec before relying on this for billing-critical paths.
 */

import "server-only";

const DEFAULT_BASE_URL = "https://api.spicyapi.ai/api/v1";

export const SPICYAPI_MODELS = {
  qwenImageTurboTextToImage: "alibaba/qwen-image-2.1-turbo/text-to-image",
  qwenImageTurboEdit: "alibaba/qwen-image-2.1-turbo/edit",
  pVideo2ProImageToVideo: "pruna-ai/p-video-2-pro/image-to-video",
} as const;

export type SpicyModel = (typeof SPICYAPI_MODELS)[keyof typeof SPICYAPI_MODELS];

export type SpicyTaskState =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "expired";

export interface SpicyEnvelope<T> {
  code: string;
  msg: string;
  data: T;
  request_id: string;
}

export interface SpicyTaskData {
  id: string;
  model: string;
  state: SpicyTaskState;
  input?: Record<string, unknown>;
  output?: { url: string; [key: string]: unknown }[];
  error?: { message: string; code?: string };
  createTime?: string;
  updateTime?: string;
}

export interface SpicyBalance {
  balanceUsd: number;
  [key: string]: unknown;
}

export class SpicyApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;

  constructor(message: string, status: number, code?: string, requestId?: string) {
    super(message);
    this.name = "SpicyApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

function getConfig() {
  const apiKey = process.env.SPICYAPI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "SPICYAPI_API_KEY is not set. Add it to .env.local (server-only, never expose to the client).",
    );
  }
  const baseUrl = process.env.SPICYAPI_BASE_URL ?? DEFAULT_BASE_URL;
  return { apiKey, baseUrl };
}

async function request<T>(
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {},
): Promise<T> {
  const { apiKey, baseUrl } = getConfig();
  const { idempotencyKey, headers, ...rest } = init;

  const res = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...headers,
    },
  });

  const body = (await res.json().catch(() => null)) as SpicyEnvelope<T> | null;

  if (!res.ok || !body) {
    throw new SpicyApiError(
      body?.msg ?? `SpicyAPI request failed with status ${res.status}`,
      res.status,
      body?.code,
      body?.request_id,
    );
  }

  return body.data;
}

// --- Task creation ---------------------------------------------------------

export interface CreateImageTaskInput {
  prompt: string;
  /** 1k | 1.5k | 2k — default 2k */
  resolution?: "1k" | "1.5k" | "2k";
  aspectRatio?:
    | "1:1"
    | "16:9"
    | "9:16"
    | "4:3"
    | "3:4"
    | "3:2"
    | "2:3"
    | "21:9"
    | "9:21"
    | "2:1"
    | "1:2"
    | "3:1"
    | "1:3"
    | "5:4"
    | "4:5";
  numOutputs?: number;
  outputFormat?: "jpeg" | "png";
  seed?: number;
}

/** Text-to-image via Qwen Image 2.1 Turbo. */
export async function createImageTask(
  input: CreateImageTaskInput,
  idempotencyKey?: string,
): Promise<SpicyTaskData> {
  return request<SpicyTaskData>("/jobs/createTask", {
    method: "POST",
    idempotencyKey,
    body: JSON.stringify({
      model: SPICYAPI_MODELS.qwenImageTurboTextToImage,
      input: {
        prompt: input.prompt,
        resolution: input.resolution ?? "2k",
        aspect_ratio: input.aspectRatio,
        num_outputs: input.numOutputs ?? 1,
        output_format: input.outputFormat ?? "jpeg",
        seed: input.seed,
      },
    }),
  });
}

export interface EditImageTaskInput {
  prompt: string;
  /** 1-10 reference images; the asset being edited goes first. */
  imageUrls: string[];
  resolution?: "1k" | "1.5k" | "2k";
  numOutputs?: number;
  outputFormat?: "jpeg" | "png";
  seed?: number;
}

/** Natural-language image editing via Qwen Image 2.1 Turbo (reuses a prior asset). */
export async function editImageTask(
  input: EditImageTaskInput,
  idempotencyKey?: string,
): Promise<SpicyTaskData> {
  return request<SpicyTaskData>("/jobs/createTask", {
    method: "POST",
    idempotencyKey,
    body: JSON.stringify({
      model: SPICYAPI_MODELS.qwenImageTurboEdit,
      input: {
        prompt: input.prompt,
        image_urls: input.imageUrls,
        resolution: input.resolution ?? "2k",
        num_outputs: input.numOutputs ?? 1,
        output_format: input.outputFormat ?? "jpeg",
        seed: input.seed,
      },
    }),
  });
}

export interface CreateVideoTaskInput {
  prompt: string;
  /** Opening frame URL — required; video mode always animates an existing image. */
  imageUrl: string;
  lastImageUrl?: string;
  resolution?: "480p" | "768p";
  /** cost | speed (default) | quality — maps to the PRD's pricing tiers. */
  generationMode?: "cost" | "speed" | "quality";
  durationSeconds?: 5 | 10;
  promptOptimizationMode?: "off" | "turbo" | "max";
  seed?: number;
}

/** Image-to-video via P-Video 2 Pro. */
export async function createVideoTask(
  input: CreateVideoTaskInput,
  idempotencyKey?: string,
): Promise<SpicyTaskData> {
  return request<SpicyTaskData>("/jobs/createTask", {
    method: "POST",
    idempotencyKey,
    body: JSON.stringify({
      model: SPICYAPI_MODELS.pVideo2ProImageToVideo,
      input: {
        prompt: input.prompt,
        image_url: input.imageUrl,
        last_image_url: input.lastImageUrl,
        resolution: input.resolution ?? "768p",
        generation_mode: input.generationMode ?? "speed",
        duration_seconds: input.durationSeconds ?? 5,
        prompt_optimization_mode: input.promptOptimizationMode ?? "off",
        seed: input.seed,
      },
    }),
  });
}

// --- Task status / lifecycle -------------------------------------------------

export async function getTask(taskId: string): Promise<SpicyTaskData> {
  return request<SpicyTaskData>(`/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, {
    method: "GET",
  });
}

export async function retryTask(taskId: string): Promise<SpicyTaskData> {
  return request<SpicyTaskData>("/jobs/retry", {
    method: "POST",
    body: JSON.stringify({ taskId }),
  });
}

export async function purgeTask(taskId: string): Promise<void> {
  await request<unknown>("/jobs/purge", {
    method: "POST",
    body: JSON.stringify({ taskId }),
  });
}

/** Polls recordInfo until a terminal state or timeoutMs elapses. */
export async function waitForTask(
  taskId: string,
  { timeoutMs = 120_000, intervalMs = 2000 }: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<SpicyTaskData> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const task = await getTask(taskId);
    if (task.state === "completed" || task.state === "failed" || task.state === "expired") {
      return task;
    }
    if (Date.now() >= deadline) {
      throw new SpicyApiError(`Task ${taskId} did not reach a terminal state in time`, 408);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

// --- Account / billing --------------------------------------------------------

export async function getBalance(): Promise<SpicyBalance> {
  return request<SpicyBalance>("/chat/credit", { method: "GET" });
}

export async function getUsage(): Promise<unknown> {
  return request<unknown>("/usage", { method: "GET" });
}

// --- Downloads -----------------------------------------------------------------

export async function getDownloadUrl(fileRef: string, download = true): Promise<{ url: string }> {
  return request<{ url: string }>("/common/download-url", {
    method: "POST",
    body: JSON.stringify({ fileRef, download }),
  });
}
