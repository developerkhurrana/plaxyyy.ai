"use client";

import Link from "next/link";
import type { PublicTemplate } from "@/lib/types";

export function TemplateCard({
  template,
  liked,
  onToggleLike,
}: {
  template: PublicTemplate;
  liked: boolean;
  onToggleLike: (id: string) => void;
}) {
  return (
    <div className="group relative rounded-xl overflow-hidden border border-neutral-800 bg-neutral-900">
      <Link href={`/templates/${template.id}`} className="block">
        <div
          style={template.coverUrl ? { backgroundImage: `url(${template.coverUrl})` } : undefined}
          className={`aspect-[3/4] bg-cover bg-center flex items-end p-3 motion-reduce:transition-none transition-transform group-hover:scale-[1.02] ${
            template.coverUrl ? "" : `bg-gradient-to-br ${template.swatch}`
          }`}
        >
          {template.disabled && (
            <span className="absolute top-2 left-2 text-[11px] font-medium bg-neutral-950/80 text-neutral-300 px-2 py-0.5 rounded-full border border-neutral-700">
              Unavailable
            </span>
          )}
          {template.tags.includes("free-trial") && (
            <span className="absolute top-2 right-10 text-[11px] font-semibold bg-emerald-500 text-neutral-950 px-2 py-0.5 rounded-full">
              FREE TRIAL
            </span>
          )}
          <span className="text-[11px] font-medium bg-neutral-950/70 text-white px-2 py-0.5 rounded-full">
            {template.category === "video" ? "Video" : "Picture"}
          </span>
        </div>
      </Link>
      <button
        type="button"
        aria-pressed={liked}
        aria-label={liked ? "Unlike template" : "Like template"}
        onClick={() => onToggleLike(template.id)}
        className="cursor-pointer absolute top-2 right-2 h-8 w-8 rounded-full bg-neutral-950/70 flex items-center justify-center"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill={liked ? "#f472b6" : "none"}
          stroke={liked ? "#f472b6" : "currentColor"}
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M12 21s-7.5-4.6-10-9.1C.6 8.6 2 5 5.5 5c2 0 3.3 1.1 4 2.2.7-1.1 2-2.2 4-2.2 3.5 0 4.9 3.6 3.5 6.9C19.5 16.4 12 21 12 21z" />
        </svg>
      </button>
      <div className="p-3 space-y-1">
        <Link href={`/templates/${template.id}`} className="font-medium text-sm hover:underline">
          {template.title}
        </Link>
        <p className="text-xs text-neutral-400">
          From {template.startingCost} credits · {template.category === "video" ? "Image + video" : "Image"}
        </p>
      </div>
    </div>
  );
}
