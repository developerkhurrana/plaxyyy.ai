"use client";

import { useEffect, useState } from "react";
import type { Asset } from "@/lib/types";

/** Full-size preview of a generated asset, opened from a Collection/Activity thumbnail. */
export function AssetLightbox({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={asset.title}
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-10 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl space-y-3 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
          visible ? "opacity-100 scale-100" : "opacity-0 scale-[0.97]"
        }`}
      >
        <div className="rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-950 flex items-center justify-center max-h-[75vh]">
          {asset.url ? (
            asset.kind === "video" ? (
              <video
                src={asset.url}
                controls
                autoPlay
                loop
                playsInline
                className="max-h-[75vh] w-full object-contain"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={asset.url} alt={asset.title} className="max-h-[75vh] w-full object-contain" />
            )
          ) : (
            <div className={`aspect-square w-full bg-gradient-to-br ${asset.swatch} flex items-center justify-center`}>
              <p className="text-sm text-white/80 px-6 text-center">
                Demo mode — no generated file to preview. Connect SpicyAPI to see the real result here.
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between text-sm text-neutral-300">
          <span>{asset.title}</span>
          <div className="flex items-center gap-4">
            {asset.url && (
              <a
                href={`/api/assets/${asset.id}/download`}
                target="_blank"
                rel="noopener"
                className="cursor-pointer underline hover:text-white transition-colors duration-150"
              >
                Download
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer underline hover:text-white transition-colors duration-150"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
