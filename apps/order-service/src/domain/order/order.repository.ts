import type { Order } from './order.entity';

/** A RabbitMQ event whose processing should be recorded for idempotency. */
export interface ProcessedEventRef {
  eventId: string;
  eventName: string;
}

/**
 * Port for persisting the Order aggregate (doubles as a NestJS DI token).
 *
 * It also owns the idempotency ledger (`ProcessedEvent`) because the only reason
 * that table exists is to make order creation exactly-once: `createForEvent`
 * writes the order AND the ledger row in ONE transaction, so a redelivered event
 * cannot create a second order. Keeping both writes behind a single port lets the
 * transaction stay encapsulated in the infrastructure adapter — the application
 * layer never sees Prisma or `$transaction`.
 */
export abstract class OrderRepository {
  /**
   * Atomically persist a brand-new order AND mark its source event processed.
   * Idempotent: if the event was already processed (duplicate `eventId`) or the
   * cart already produced an order (duplicate `cartId`), nothing is written and
   * `{ created: false }` is returned. Otherwise both rows commit together.
   */
  abstract createForEvent(
    order: Order,
    event: ProcessedEventRef,
  ): Promise<{ created: boolean }>;

  /** Fast-path idempotency check (avoids opening a transaction for a known dup). */
  abstract hasProcessedEvent(eventId: string): Promise<boolean>;

  /** Load the full aggregate (with its lines), or null if it doesn't exist. */
  abstract findById(id: string): Promise<Order | null>;

  /** Persist a mutation of an existing order (e.g. a status change). */
  abstract save(order: Order): Promise<void>;
}
