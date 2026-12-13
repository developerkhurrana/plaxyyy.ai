import { Suspense } from "react";
import { PayView } from "./pay-view";

export default function CheckoutPayPage() {
  return (
    <Suspense fallback={<div className="px-4 py-10 text-neutral-400">Loading…</div>}>
      <PayView />
    </Suspense>
  );
}
