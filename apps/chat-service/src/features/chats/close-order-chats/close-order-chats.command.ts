import type { OrderClosedEvent } from '@food-delivery/shared-events';

export class CloseOrderChatsCommand {
  constructor(public readonly event: OrderClosedEvent) {}
}
