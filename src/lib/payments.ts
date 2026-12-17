/**
 * Payment processor boundary. The rest of the app talks to `PaymentProvider`;
 * adding a real processor (CCBill, Segpay, Verotel, Epoch, ...) means one new
 * implementation of this interface, selected with PAYMENT_PROVIDER.
 *
 * Every implementation MUST verify webhook authenticity itself (signature /
 * shared secret / IP allow-list as the processor documents). The store then
 * checks amount and currency against the stored order and grants credits once.
 */

import "server-only";
import type { Order } from "./types";

export interface VerifiedPaymentEvent {
  /** Processor's unique event ID — replays of the same ID are ignored. */
  eventId: string;
  /** Our order ID, as passed to the processor when the checkout was created. */
  orderId: string;
  status: "paid" | "failed";
  amountMinor: number;
  currency: string;
}

export interface PaymentProvider {
  readonly id: string;
  /** Registers the order with the processor and returns where to send the buyer. */
  createCheckout(order: Order): Promise<{ providerOrderId: string; checkoutUrl: string }>;
  /** Returns the event if, and only if, the request is authentic. */
  verifyWebhook(req: Request): Promise<VerifiedPaymentEvent | null>;
}

/**
 * Development-only processor. The hosted page is our own /checkout/pay, and
 * "paying" goes through /api/checkout/simulate (owner-checked) — never through
 * the public webhook, which this provider rejects outright.
 */
const simulator: PaymentProvider = {
  id: "simulator",
  async createCheckout(order) {
    return { providerOrderId: order.id, checkoutUrl: `/checkout/pay?order=${order.id}` };
  },
  async verifyWebhook() {
    return null;
  },
};

export function simulatorEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.PAYMENT_SIMULATOR === "1";
}

/** The configured processor, or undefined when checkout must stay disabled. */
export function getPaymentProvider(): PaymentProvider | undefined {
  const id = process.env.PAYMENT_PROVIDER ?? "simulator";
  if (id === "simulator") return simulatorEnabled() ? simulator : undefined;
  // Real processors are registered here once a merchant account is approved.
  console.error(`[payments] unknown PAYMENT_PROVIDER "${id}"; checkout disabled`);
  return undefined;
}
