"use client";

import Link from "next/link";
import type { Template } from "@/lib/types";
import { IMAGE_CREDITS } from "@/lib/pricing";

export function TemplateCard({
  template,
  liked,
  onToggleLike,
}: {
  template: Template;
  liked: boolean;
  onToggleLike: (id: string) => void;
}) {
  return (
    <div className="group relative rounded-xl overflow-hidden border border-neutral-800 bg-neutral-900">
      <Link href={`/templates/${template.id}`} className="block">
        <div
          className={`aspect-[3/4] bg-gradient-to-br ${template.swatch} flex items-end p-3 motion-reduce:transition-none transition-transform group-hover:scale-[1.02]`}
        >
          {template.disabled && (
            <span className="absolute top-2 left-2 text-[11px] font-medium bg-neutral-950/80 text-neutral-300 px-2 py-0.5 rounded-full border border-neutral-700">
              Unavailable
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
        className="absolute top-2 right-2 h-8 w-8 rounded-full bg-neutral-950/70 flex items-center justify-center text-lg"
      >
        <span aria-hidden>{liked ? "❤️" : "🤍"}</span>
      </button>
      <div className="p-3 space-y-1">
        <Link href={`/templates/${template.id}`} className="font-medium text-sm hover:underline">
          {template.title}
        </Link>
        <p className="text-xs text-neutral-400">
          From {IMAGE_CREDITS} credits · {template.category === "video" ? "Image + video" : "Image"}
        </p>
      </div>
    </div>
  );
}
