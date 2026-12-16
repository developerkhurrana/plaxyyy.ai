"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TemplateCard } from "@/components/template-card";
import type { PublicTemplate } from "@/lib/types";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "trending", label: "Trending" },
  { id: "new", label: "New" },
  { id: "picture", label: "Picture" },
  { id: "video", label: "Video" },
];

type LoadedTemplate = PublicTemplate & { liked: boolean };

export function ExploreView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const view = searchParams.get("view") === "liked" ? "liked" : "discover";
  const filter = searchParams.get("filter") ?? "all";

  const [items, setItems] = useState<LoadedTemplate[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set(key, value);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  const load = useCallback(
    async (cursor: number) => {
      setLoading(true);
      const res = await fetch(
        `/api/templates?filter=${filter}&view=${view}&cursor=${cursor}`,
      );
      const data = await res.json();
      setItems((prev) => (cursor === 0 ? data.items : [...prev, ...data.items]));
      setNextCursor(data.nextCursor);
      setLoading(false);
    },
    [filter, view],
  );

  useEffect(() => {
    load(0);
  }, [load]);

  async function toggleLike(id: string) {
    setItems((prev) =>
      view === "liked"
        ? prev.filter((t) => t.id !== id)
        : prev.map((t) => (t.id === id ? { ...t, liked: !t.liked } : t)),
    );
    await fetch(`/api/likes/${id}`, { method: "POST" });
  }

  function reset() {
    router.replace(pathname, { scroll: false });
  }

  return (
    <div className="px-4 md:px-8 py-6 max-w-6xl mx-auto space-y-5">
      <div className="flex items-center gap-2 border-b border-neutral-800">
        {(["discover", "liked"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setParam("view", v)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              view === v
                ? "border-pink-400 text-white"
                : "border-transparent text-neutral-400 hover:text-white"
            }`}
          >
            {v === "discover" ? "Discover" : "Liked"}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setParam("filter", f.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              filter === f.id
                ? "bg-pink-500 border-pink-500 text-neutral-950"
                : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {items.length === 0 && !loading ? (
        <div className="py-16 text-center space-y-3">
          <p className="text-neutral-400">
            {view === "liked" ? "You haven't liked anything yet." : "No templates match these filters."}
          </p>
          <button
            onClick={reset}
            className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-sm font-medium"
          >
            Reset
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
          {items.map((t) => (
            <TemplateCard key={t.id} template={t} liked={t.liked} onToggleLike={toggleLike} />
          ))}
        </div>
      )}

      {nextCursor !== null && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() => load(nextCursor)}
            disabled={loading}
            className="px-4 py-2 rounded-lg border border-neutral-700 text-sm hover:bg-neutral-900 disabled:opacity-50"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
