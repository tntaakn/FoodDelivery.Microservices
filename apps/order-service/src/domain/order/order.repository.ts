import type { OutboxMessageInput } from '@food-delivery/shared-messaging';
import type { Order } from './order.entity';

/** A RabbitMQ event whose processing should be recorded for idempotency. */
export interface ProcessedEventRef {
  eventId: string;
  eventName: string;
}

/**
 * Port for persisting the Order aggregate (doubles as a NestJS DI token).
 *
 * It owns two cross-cutting write-side concerns so the application layer never
 * sees Prisma or `$transaction`:
 *  - the **idempotency ledger** (`ProcessedEvent`), which makes order creation
 *    exactly-once, and
 *  - the **transactional outbox**: every mutation accepts the integration events
 *    to emit and persists them IN THE SAME transaction as the aggregate, so a
 *    crash can never commit the state change while losing the event.
 */
export abstract class OrderRepository {
  /**
   * Atomically persist a brand-new order, mark its source event processed, AND
   * enqueue its outbox events — all in one transaction. Idempotent: a duplicate
   * `eventId` or `cartId` writes nothing and returns `{ created: false }`.
   */
  abstract createForEvent(
    order: Order,
    event: ProcessedEventRef,
    outbox: OutboxMessageInput[],
  ): Promise<{ created: boolean }>;

  /** Fast-path idempotency check (avoids opening a transaction for a known dup). */
  abstract hasProcessedEvent(eventId: string): Promise<boolean>;

  /** Load the full aggregate (with its lines + delivery state + version), or null. */
  abstract findById(id: string): Promise<Order | null>;

  /**
   * Persist a mutation of an existing order AND enqueue its outbox events in one
   * transaction. Uses optimistic concurrency: the write matches the loaded
   * `version`; a concurrent change makes it miss and a ConflictException (409) is
   * thrown so the caller can retry against fresh state.
   */
  abstract save(order: Order, outbox: OutboxMessageInput[]): Promise<void>;

  /**
   * Load orders still `PENDING` payment older than `cutoff` (the VNPay-stuck
   * sweep). Bounded by `limit` so a backlog is drained in batches.
   */
  abstract findPendingPaymentsOlderThan(cutoff: Date, limit: number): Promise<Order[]>;

  /**
   * Load orders left `CONFIRMING` (placed/paid but never accepted by the
   * restaurant) older than `cutoff` — the unconfirmed-order timeout sweep.
   * Bounded by `limit` so a backlog is drained in batches.
   */
  abstract findUnconfirmedOrdersOlderThan(cutoff: Date, limit: number): Promise<Order[]>;
}
