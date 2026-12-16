"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Asset, AssetKind } from "@/lib/types";
import { AssetMedia } from "@/components/asset-media";
import { AssetLightbox } from "@/components/asset-lightbox";

export function CollectionView() {
  const [filter, setFilter] = useState<AssetKind | "all">("all");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = filter === "all" ? "" : `?kind=${filter}`;
    const res = await fetch(`/api/assets${qs}`);
    const data = await res.json();
    setAssets(data.items);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: string) {
    setAssets((prev) => prev.filter((a) => a.id !== id));
    setConfirmingId(null);
    await fetch(`/api/assets/${id}`, { method: "DELETE" });
  }

  async function report(id: string) {
    await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assetId: id, reason: "User-submitted report" }),
    });
    setReportingId(null);
  }

  const previewAsset = assets.find((a) => a.id === previewId) ?? null;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <h1 className="text-xl font-semibold">Collection</h1>

      <div className="flex gap-2">
        {(["all", "image", "video"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`cursor-pointer px-3 py-1.5 rounded-full text-xs font-medium border capitalize transition-colors duration-150 ${
              filter === f
                ? "bg-pink-500 border-pink-500 text-neutral-950"
                : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {!loading && assets.length === 0 && (
        <p className="text-neutral-400 py-10 text-center">
          Nothing here yet. Generate something in{" "}
          <Link href="/studio" className="underline text-pink-400">
            Studio
          </Link>
          .
        </p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {assets.map((asset, i) => (
          <div
            key={asset.id}
            style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
            className="animate-[fadeIn_300ms_ease-out_backwards] rounded-xl overflow-hidden border border-neutral-800 bg-neutral-900"
          >
            <button
              type="button"
              onClick={() => setPreviewId(asset.id)}
              className="block w-full cursor-pointer text-left"
              aria-label={`Open ${asset.title} preview`}
            >
              <AssetMedia asset={asset} />
            </button>
            <div className="p-3 space-y-2 text-xs">
              <p className="font-medium text-sm text-neutral-200">{asset.title}</p>
              {asset.deletionAt && (
                <p className="text-amber-400">
                  Guest copy — deletes {new Date(asset.deletionAt).toLocaleString()}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {asset.url ? (
                  <a
                    href={`/api/assets/${asset.id}/download`}
                    target="_blank"
                    rel="noopener"
                    className="cursor-pointer underline text-neutral-300 hover:text-neutral-100 transition-colors duration-150"
                  >
                    Download
                  </a>
                ) : (
                  <span className="text-neutral-600" title="Demo mode has no generated file to download">
                    Download
                  </span>
                )}
                {asset.templateId && (
                  <Link
                    href={`/studio?template=${asset.templateId}`}
                    className="cursor-pointer underline text-neutral-300 hover:text-neutral-100 transition-colors duration-150"
                  >
                    Reuse settings
                  </Link>
                )}
                {asset.kind === "image" && (
                  <Link
                    href={`/studio?mode=video&source=${asset.id}${asset.templateId ? `&template=${asset.templateId}` : ""}`}
                    className="cursor-pointer underline text-pink-400 hover:text-pink-300 transition-colors duration-150"
                  >
                    Animate
                  </Link>
                )}
                {reportingId === asset.id ? (
                  <button
                    onClick={() => report(asset.id)}
                    className="cursor-pointer underline text-amber-400 hover:text-amber-300 transition-colors duration-150"
                  >
                    Confirm report
                  </button>
                ) : (
                  <button
                    onClick={() => setReportingId(asset.id)}
                    className="cursor-pointer underline text-neutral-400 hover:text-neutral-200 transition-colors duration-150"
                  >
                    Report
                  </button>
                )}
                {confirmingId === asset.id ? (
                  <button
                    onClick={() => remove(asset.id)}
                    className="cursor-pointer underline text-red-400 hover:text-red-300 transition-colors duration-150"
                  >
                    Confirm delete
                  </button>
                ) : (
                  <button
                    onClick={() => setConfirmingId(asset.id)}
                    className="cursor-pointer underline text-neutral-400 hover:text-neutral-200 transition-colors duration-150"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {previewAsset && <AssetLightbox asset={previewAsset} onClose={() => setPreviewId(null)} />}
    </div>
  );
}
