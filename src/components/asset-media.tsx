"use client";

import { useState } from "react";
import type { Asset } from "@/lib/types";
import { aspectClassForRatio } from "@/lib/asset-ui";

/**
 * Renders a generated asset: the real image/video when the provider returned
 * one, or the gradient swatch placeholder when running in simulated/demo mode
 * (no SPICYAPI_API_KEY, so `asset.url` is absent). Fades the real media in
 * once it has actually decoded, over a reserved aspect-ratio box, so the grid
 * never jumps between the loading and loaded states.
 */
export function AssetMedia({
  asset,
  className = "",
  hoverPreview = true,
}: {
  asset: Asset;
  className?: string;
  /** Play video on hover (desktop) instead of showing a static first frame. */
  hoverPreview?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const aspect = aspectClassForRatio(asset.ratio);

  if (!asset.url) {
    return (
      <div className={`relative ${aspect} bg-gradient-to-br ${asset.swatch} flex items-end p-2 ${className}`}>
        <MediaBadge asset={asset} />
        <TrialBadge asset={asset} />
      </div>
    );
  }

  return (
    <div className={`group relative overflow-hidden bg-neutral-900 ${aspect} ${className}`}>
      {!loaded && <div className="absolute inset-0 animate-pulse bg-neutral-800" />}
      {asset.kind === "video" ? (
        <video
          src={asset.url}
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={asset.title}
          onLoadedData={() => setLoaded(true)}
          onMouseEnter={(e) => {
            if (hoverPreview) void e.currentTarget.play().catch(() => {});
          }}
          onMouseLeave={(e) => {
            if (!hoverPreview) return;
            e.currentTarget.pause();
            e.currentTarget.currentTime = 0;
          }}
          className={`h-full w-full object-cover transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:scale-100 ${
            loaded ? "opacity-100 scale-100" : "opacity-0 scale-[0.98]"
          }`}
        />
      ) : (
        // External provider CDN URL: next/image would need its domain allow-listed,
        // and the account for it is pilot-only — plain <img> keeps this unblocked.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={asset.url}
          alt={asset.title}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          className={`h-full w-full object-cover transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:scale-100 ${
            loaded ? "opacity-100 scale-100" : "opacity-0 scale-[0.98]"
          }`}
        />
      )}
      <MediaBadge asset={asset} />
      <TrialBadge asset={asset} />
      {asset.kind === "video" && (
        <span className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-100 group-hover:opacity-0 transition-opacity duration-150">
          <svg viewBox="0 0 24 24" className="h-10 w-10 drop-shadow" fill="white" aria-hidden="true">
            <circle cx="12" cy="12" r="11" fillOpacity="0.35" />
            <path d="M10 8.5v7l6-3.5-6-3.5Z" />
          </svg>
        </span>
      )}
    </div>
  );
}

function MediaBadge({ asset }: { asset: Asset }) {
  return (
    <span className="absolute bottom-2 left-2 text-[11px] bg-neutral-950/70 text-white px-2 py-0.5 rounded-full pointer-events-none">
      {asset.kind === "video" ? `Video · ${asset.duration}s` : "Image"} · {asset.resolution}
    </span>
  );
}

function TrialBadge({ asset }: { asset: Asset }) {
  if (!asset.usedTrial) return null;
  return (
    <span className="absolute top-2 right-2 text-[11px] font-semibold bg-emerald-500 text-neutral-950 px-2 py-0.5 rounded-full pointer-events-none">
      FREE TRIAL
    </span>
  );
}
