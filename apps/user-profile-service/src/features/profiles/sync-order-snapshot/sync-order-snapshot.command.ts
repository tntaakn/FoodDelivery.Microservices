import type {
  OrderCreatedEvent,
  OrderStatusChangedEvent,
} from '@food-delivery/shared-events';

export type OrderSnapshotSourceEvent = OrderCreatedEvent | OrderStatusChangedEvent;

export class SyncOrderSnapshotCommand {
  constructor(
    readonly eventName: string,
    readonly event: OrderSnapshotSourceEvent,
  ) {}
}
