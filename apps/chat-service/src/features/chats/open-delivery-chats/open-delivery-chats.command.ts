import type { DeliveryAssignedEvent } from '@food-delivery/shared-events';

export class OpenDeliveryChatsCommand {
  constructor(public readonly event: DeliveryAssignedEvent) {}
}
