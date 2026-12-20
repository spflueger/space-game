import type { Order } from "../types.js";

/**
 * Order sync with the server (ADR-002 §5: Ready never runs ahead of the server).
 *
 * Every request carries the player's whole order list, so only the newest one matters: at most one
 * request is on the way, and while it is, a newer list replaces the one waiting (an older list is
 * never sent after a newer one). Ready goes with the orders it locks in, in the same request.
 */
export interface OrderSender<A> {
  /**
   * Sends this order list (with Ready if `ready`), after the request on the way. Resolves with
   * the server's answer, or null when a newer list replaced it before it was sent or the request
   * failed.
   */
  send(orders: readonly Order[], ready: boolean): Promise<A | null>;
  /** Whether a newer list waits to be sent: then an answer is already out of date. */
  hasWaiting(): boolean;
}

/**
 * Makes the sender. `post` makes one request; `onBusy` hears when sending starts (true) and when
 * nothing is left to send (false).
 */
export function createOrderSender<A>(
  post: (orders: readonly Order[], ready: boolean) => Promise<A>,
  onBusy: (busy: boolean) => void = () => {}
): OrderSender<A> {
  let waiting: { orders: readonly Order[]; ready: boolean; done: (answer: A | null) => void } | null = null;
  let sending = false;

  const pump = async () => {
    if (sending) return;
    sending = true;
    onBusy(true);
    while (waiting) {
      const job = waiting;
      waiting = null;
      let answer: A | null = null;
      try {
        answer = await post(job.orders, job.ready);
      } catch {
        answer = null;
      }
      job.done(answer);
    }
    sending = false;
    onBusy(false);
  };

  return {
    send(orders, ready) {
      waiting?.done(null);
      const answer = new Promise<A | null>((done) => {
        waiting = { orders, ready, done };
      });
      void pump();
      return answer;
    },
    hasWaiting: () => waiting !== null,
  };
}
