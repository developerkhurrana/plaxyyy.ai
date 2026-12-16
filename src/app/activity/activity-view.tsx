"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Asset, Job, JobStatus } from "@/lib/types";
import { AssetMedia } from "@/components/asset-media";
import { AssetLightbox } from "@/components/asset-lightbox";
import { aspectClassForRatio } from "@/lib/asset-ui";

const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "Queued — waiting for a worker",
  processing: "Processing your request",
  checking: "Checking your result",
  ready: "Ready",
  rejected: "Not approved",
  failed: "Couldn't deliver",
};

const STATUS_COLOR: Record<JobStatus, string> = {
  queued: "bg-neutral-700 text-neutral-200",
  processing: "bg-blue-900 text-blue-200",
  checking: "bg-indigo-900 text-indigo-200",
  ready: "bg-emerald-900 text-emerald-200",
  rejected: "bg-amber-900 text-amber-200",
  failed: "bg-red-900 text-red-200",
};

const IN_FLIGHT: JobStatus[] = ["queued", "processing", "checking"];

export function ActivityView() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("job");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const [jobsRes, assetsRes] = await Promise.all([fetch("/api/jobs"), fetch("/api/assets")]);
      if (cancelled) return;
      const jobsData = await jobsRes.json();
      const assetsData = await assetsRes.json();
      setJobs(jobsData.items);
      setAssets(assetsData.items);
    }
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const previewAsset = previewId ? (assetById.get(previewId) ?? null) : null;

  if (jobs === null) {
    return <div className="px-4 py-10 text-neutral-400">Loading…</div>;
  }

  if (jobs.length === 0) {
    return (
      <div className="px-4 py-16 text-center space-y-3">
        <p className="text-neutral-400">No jobs yet.</p>
        <Link href="/studio" className="underline text-sm text-pink-400">
          Go to Studio
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-3">
      <h1 className="text-xl font-semibold">Activity</h1>
      {jobs.map((job) => {
        const asset = job.resultAssetId ? assetById.get(job.resultAssetId) : undefined;
        return (
          <div
            key={job.id}
            className={`rounded-xl border p-4 space-y-3 transition-colors duration-150 ${
              job.id === highlightId ? "border-pink-500" : "border-neutral-800"
            } bg-neutral-900`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium capitalize">
                {job.mode} · {job.resolution}
                {job.mode === "video" ? ` · ${job.duration}s` : ""} · {job.ratio}
              </span>
              <span className={`text-xs px-2 py-1 rounded-full ${STATUS_COLOR[job.status]}`}>
                {STATUS_LABEL[job.status]}
              </span>
            </div>
            <p className="text-xs text-neutral-500">{job.prompt}</p>

            {job.status === "ready" &&
              (asset ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setPreviewId(asset.id)}
                    className="block w-40 cursor-pointer rounded-lg overflow-hidden"
                    aria-label={`Open ${asset.title} preview`}
                  >
                    <AssetMedia asset={asset} hoverPreview={false} />
                  </button>
                  <div className="flex items-center gap-4 text-sm">
                    {asset.url && (
                      <a
                        href={`/api/assets/${asset.id}/download`}
                        target="_blank"
                        rel="noopener"
                        className="cursor-pointer underline text-pink-400 hover:text-pink-300 transition-colors duration-150"
                      >
                        Download
                      </a>
                    )}
                    <Link
                      href="/collection"
                      className="cursor-pointer underline text-neutral-300 hover:text-neutral-100 transition-colors duration-150"
                    >
                      View in Collection
                    </Link>
                  </div>
                </div>
              ) : (
                <Link href="/collection" className="inline-block text-sm text-pink-400 underline">
                  View in Collection
                </Link>
              ))}

            {(job.status === "rejected" || job.status === "failed") && (
              <div className="space-y-2">
                <p className="text-sm text-neutral-300">{job.failureReason}</p>
                <Link
                  href={job.templateId ? `/studio?template=${job.templateId}` : "/studio"}
                  className="inline-block text-sm text-pink-400 underline"
                >
                  Try again
                </Link>
              </div>
            )}

            {IN_FLIGHT.includes(job.status) && (
              <div className="space-y-2">
                <div
                  className={`w-40 rounded-lg bg-neutral-800 animate-pulse ${aspectClassForRatio(job.ratio)}`}
                  aria-hidden="true"
                />
                <p className="text-xs text-neutral-500">
                  This page updates automatically — you can keep browsing while it finishes.
                </p>
              </div>
            )}
          </div>
        );
      })}

      {previewAsset && <AssetLightbox asset={previewAsset} onClose={() => setPreviewId(null)} />}
    </div>
  );
}
