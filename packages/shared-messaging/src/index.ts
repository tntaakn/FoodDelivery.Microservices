/**
 * Cross-service RabbitMQ reliability contract — the single source of truth that
 * BOTH the publisher/relay side and the consumer side must agree on.
 *
 * This package is loaded as RAW `.ts` at runtime (Node 22 type-stripping, like
 * `@food-delivery/shared-events`), so it must stay framework-free and free of
 * runtime third-party imports, real `enum`s, and constructor parameter
 * properties. It contains ONLY pure data + functions. The actual AMQP connection
 * lives in each service's compiled infrastructure code.
 *
 * Two concerns live here:
 *  1. The **wire envelope** that `@nestjs/microservices` RMQ consumers expect
 *     (`{ pattern, data }`), so a hand-rolled publisher (the outbox relay) and a
 *     NestJS `@EventPattern` consumer interoperate byte-for-byte.
 *  2. The **dead-letter + delayed-retry topology** naming and backoff policy, so
 *     every consumer derives the SAME `<queue>.dlq` / `<queue>.retry.<ttl>ms`
 *     names and the SAME backoff schedule.
 */

/** The message body shape a NestJS RMQ `emit`/`@EventPattern` pair exchanges. */
export interface RmqEnvelope {
  /** Routing key — matched against `@EventPattern(<pattern>)` on the consumer. */
  pattern: string;
  /** The event payload handed to the `@Payload()` argument. */
  data: unknown;
}

/** Build the NestJS-compatible envelope a consumer's deserializer understands. */
export function rmqEnvelope(pattern: string, data: unknown): RmqEnvelope {
  return { pattern, data };
}

// ── Queue-name contract ──────────────────────────────────────────────────────

/**
 * Canonical queue-name contract — the single source of truth for every business
 * queue in the system, and a one-line statement of the producer → consumer flow
 * each one carries.
 *
 * Each service still reads its queue name from an env var (so a deployment can
 * rename or namespace queues), but these are the DEFAULT names every producer
 * and consumer must agree on. The dead-letter / delayed-retry queues are NOT
 * listed separately: they are DERIVED from each main queue via `dlqName()` and
 * `retryQueuesFor()`, so the contract stays small and there is exactly one place
 * to add a new queue.
 */
export const QUEUE_NAMES = {
  /** cart-service → order-service: a checked-out cart becomes an order. */
  CART_CHECKOUT: 'cart_checkout_queue',
  /** payment-service → order-service: a VNPay payment was confirmed (IPN/return). */
  PAYMENT_COMPLETED: 'payment_completed_queue',
  /** restaurant-service → cart-service: a menu item's price/availability changed. */
  MENU_ITEM_UPDATED: 'menu_item_updated_queue',
  /** order-service → chat-service: order lifecycle drives conversation creation. */
  CHAT_LIFECYCLE: 'chat_lifecycle_queue',
  /** order-service → user-profile-service: order snapshot for profile stats. */
  USER_PROFILE: 'user_profile_queue',
} as const;

/** A canonical business-queue name from the contract above. */
export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Every business (main) queue name. DLQ/retry queues are derived from these. */
export const ALL_QUEUE_NAMES: readonly string[] = Object.values(QUEUE_NAMES);

/**
 * The full physical topology one main queue expands into: the queue itself, its
 * dead-letter queue, and its delayed-retry queues. Handy for declaring or
 * auditing the broker topology from the contract.
 */
export function topologyFor(queue: string): {
  main: string;
  dlq: string;
  retries: string[];
} {
  return {
    main: queue,
    dlq: dlqName(queue),
    retries: retryQueuesFor(queue).map((r) => r.name),
  };
}

/**
 * A row to be appended to a service's Outbox table IN THE SAME DB transaction as
 * the business change. A background relay later publishes it with publisher
 * confirms and only then marks it sent — closing the dual-write gap.
 */
export interface OutboxMessageInput {
  /** Stable per-emission id (UUID). Carried in the payload; consumers dedupe on it. */
  eventId: string;
  /** Routing key / `@EventPattern` value, e.g. `order.created`. */
  eventName: string;
  /** Physical destination queue, e.g. `user_profile_queue`. */
  queue: string;
  /** Event body; persisted as JSON and sent verbatim as the envelope `data`. */
  payload: unknown;
}

// ── Dead-letter + delayed-retry topology ─────────────────────────────────────

/**
 * Backoff schedule (ms) for transient consumer failures. A failed delivery is
 * re-published to the retry queue whose TTL matches the attempt, and dead-letters
 * back into the main queue once the TTL elapses — so a struggling DB is retried
 * with INCREASING delay instead of a tight requeue loop. Capped at the last level.
 */
export const RETRY_BACKOFFS_MS = [10_000, 30_000, 120_000];

/** Total delivery attempts before a transient failure is parked in the DLQ. */
export const MAX_DELIVERY_ATTEMPTS = 5;

/** Header carrying how many times a message has already been retried (0 first time). */
export const ATTEMPTS_HEADER = 'x-attempts';

/** Header carrying the human-readable reason a message landed in the DLQ. */
export const DEATH_REASON_HEADER = 'x-death-reason';

/** The parking-lot queue for a main queue: poison + retry-exhausted messages. */
export function dlqName(queue: string): string {
  return `${queue}.dlq`;
}

/** A delay queue for one backoff level. Holds messages for `ttlMs`, then re-routes to `queue`. */
export function retryQueueName(queue: string, ttlMs: number): string {
  return `${queue}.retry.${ttlMs}ms`;
}

/** Every (ttl, queue-name) retry level a main queue needs declared. */
export function retryQueuesFor(queue: string): Array<{ ttlMs: number; name: string }> {
  return RETRY_BACKOFFS_MS.map((ttlMs) => ({ ttlMs, name: retryQueueName(queue, ttlMs) }));
}

/**
 * Backoff (ms) to wait before the Nth retry. `attempt` is 1-based: the upcoming
 * retry number (1 = first retry). Levels past the last reuse the final (capped) delay.
 */
export function backoffMsForAttempt(attempt: number): number {
  const index = Math.min(Math.max(attempt, 1) - 1, RETRY_BACKOFFS_MS.length - 1);
  return RETRY_BACKOFFS_MS[index];
}
