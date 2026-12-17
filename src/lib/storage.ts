/**
 * Private media storage on Supabase Storage (REST API, service-role key).
 *
 * Buckets (supabase/migrations/*_storage.sql):
 *   media       — released results, served only via short-lived signed URLs
 *   quarantine  — blocked outputs kept for review and mandatory reporting
 *
 * When SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are unset (local dev), storage
 * is disabled and callers fall back to the provider's own URL.
 */

import "server-only";

export type Bucket = "media" | "quarantine";

export const SIGNED_URL_TTL_SEC = 10 * 60;
const MAX_BYTES = 100 * 1024 * 1024;

function config(): { url: string; key: string } | undefined {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return undefined;
  return { url: url.replace(/\/$/, ""), key };
}

export function storageEnabled(): boolean {
  return Boolean(config());
}

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

function encodePath(objectPath: string): string {
  return objectPath.split("/").map(encodeURIComponent).join("/");
}

/**
 * Downloads `sourceUrl` and stores it at `${prefix}.${ext}` in `bucket`.
 * Returns the object path. Throws on any failure; callers decide whether to retry.
 */
export async function copyFromUrl(bucket: Bucket, prefix: string, sourceUrl: string): Promise<string> {
  const cfg = config();
  if (!cfg) throw new Error("storage_disabled");

  const src = await fetch(sourceUrl, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
  if (!src.ok) throw new Error(`source_http_${src.status}`);
  const contentType = (src.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = EXT_BY_TYPE[contentType];
  if (!ext) throw new Error(`unsupported_content_type:${contentType || "none"}`);
  const body = await src.arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new Error("source_too_large");

  const objectPath = `${prefix}.${ext}`;
  const res = await fetch(`${cfg.url}/storage/v1/object/${bucket}/${encodePath(objectPath)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": contentType,
      "x-upsert": "true", // a retried copy overwrites the same key
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`storage_upload_http_${res.status}`);
  return objectPath;
}

/** A link that expires after `ttlSec`. `download` sets Content-Disposition. */
export async function signedUrl(
  bucket: Bucket,
  objectPath: string,
  opts: { ttlSec?: number; download?: string | boolean } = {},
): Promise<string> {
  const cfg = config();
  if (!cfg) throw new Error("storage_disabled");
  const res = await fetch(`${cfg.url}/storage/v1/object/sign/${bucket}/${encodePath(objectPath)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: opts.ttlSec ?? SIGNED_URL_TTL_SEC }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`storage_sign_http_${res.status}`);
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) throw new Error("storage_sign_bad_response");
  const url = new URL(`${cfg.url}/storage/v1${data.signedURL}`);
  if (opts.download) url.searchParams.set("download", opts.download === true ? "" : opts.download);
  return url.toString();
}

/** Signs many objects in one request. Paths that fail to sign map to undefined. */
export async function signedUrls(
  bucket: Bucket,
  objectPaths: string[],
  ttlSec = SIGNED_URL_TTL_SEC,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const cfg = config();
  if (!cfg || objectPaths.length === 0) return out;
  const res = await fetch(`${cfg.url}/storage/v1/object/sign/${bucket}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: ttlSec, paths: objectPaths }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`storage_sign_http_${res.status}`);
  const rows = (await res.json()) as { path?: string; signedURL?: string | null }[];
  for (const row of rows) {
    if (row.path && row.signedURL) out.set(row.path, `${cfg.url}/storage/v1${row.signedURL}`);
  }
  return out;
}

export async function removeObject(bucket: Bucket, objectPath: string): Promise<void> {
  const cfg = config();
  if (!cfg) return;
  const res = await fetch(`${cfg.url}/storage/v1/object/${bucket}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: [objectPath] }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`storage_delete_http_${res.status}`);
}
