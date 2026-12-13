import { Suspense } from "react";
import { ActivityView } from "./activity-view";

export default function ActivityPage() {
  return (
    <Suspense fallback={<div className="px-4 py-10 text-neutral-400">Loading…</div>}>
      <ActivityView />
    </Suspense>
  );
}
