import { Suspense } from "react";
import { StudioView } from "./studio-view";

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="px-4 py-10 text-neutral-400">Loading…</div>}>
      <StudioView />
    </Suspense>
  );
}
