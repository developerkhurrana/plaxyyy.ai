"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Asset, AssetKind } from "@/lib/types";

export function CollectionView() {
  const [filter, setFilter] = useState<AssetKind | "all">("all");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);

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

  function download(asset: Asset) {
    const blob = new Blob(
      [
        `Muse Studio export\nAsset: ${asset.title}\nKind: ${asset.kind}\nRatio: ${asset.ratio}\nResolution: ${asset.resolution}\nCreated: ${new Date(asset.createdAt).toISOString()}\n\nThis is a prototype placeholder file standing in for the real generated media.`,
      ],
      { type: "text/plain" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${asset.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <h1 className="text-xl font-semibold">Collection</h1>

      <div className="flex gap-2">
        {(["all", "image", "video"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border capitalize transition-colors ${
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
        {assets.map((asset) => (
          <div key={asset.id} className="rounded-xl overflow-hidden border border-neutral-800 bg-neutral-900">
            <div className={`aspect-square bg-gradient-to-br ${asset.swatch} flex items-end p-2`}>
              <span className="text-[11px] bg-neutral-950/70 text-white px-2 py-0.5 rounded-full">
                {asset.kind === "video" ? `Video · ${asset.duration}s` : "Image"} · {asset.resolution}
              </span>
            </div>
            <div className="p-3 space-y-2 text-xs">
              <p className="font-medium text-sm text-neutral-200">{asset.title}</p>
              {asset.deletionAt && (
                <p className="text-amber-400">
                  Guest copy — deletes {new Date(asset.deletionAt).toLocaleString()}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button onClick={() => download(asset)} className="underline text-neutral-300">
                  Download
                </button>
                {asset.templateId && (
                  <Link href={`/studio?template=${asset.templateId}`} className="underline text-neutral-300">
                    Reuse settings
                  </Link>
                )}
                {asset.kind === "image" && (
                  <Link
                    href={`/studio?mode=video&source=${asset.id}${asset.templateId ? `&template=${asset.templateId}` : ""}`}
                    className="underline text-pink-400"
                  >
                    Animate
                  </Link>
                )}
                {reportingId === asset.id ? (
                  <button onClick={() => report(asset.id)} className="underline text-amber-400">
                    Confirm report
                  </button>
                ) : (
                  <button onClick={() => setReportingId(asset.id)} className="underline text-neutral-400">
                    Report
                  </button>
                )}
                {confirmingId === asset.id ? (
                  <button onClick={() => remove(asset.id)} className="underline text-red-400">
                    Confirm delete
                  </button>
                ) : (
                  <button onClick={() => setConfirmingId(asset.id)} className="underline text-neutral-400">
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
