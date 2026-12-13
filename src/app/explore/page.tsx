import { Suspense } from "react";
import { ExploreView } from "./explore-view";

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="px-4 py-10 text-neutral-400">Loading…</div>}>
      <ExploreView />
    </Suspense>
  );
}
