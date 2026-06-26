import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EVENT_PATTERNS,
  type MenuItemUpdatedEvent,
} from '@food-delivery/shared-events';
import { type OutboxMessageInput, QUEUE_NAMES } from '@food-delivery/shared-messaging';

/**
 * Builds the Outbox row for `menu.item.updated`, tagged with the queue
 * cart-service consumes. The handler hands this to the repository, which persists
 * it in the SAME transaction as the MenuItem change.
 */
@Injectable()
export class RestaurantOutboxFactory {
  private readonly menuItemUpdatedQueue: string;

  constructor(config: ConfigService) {
    this.menuItemUpdatedQueue = config.get<string>(
      'RABBITMQ_MENU_ITEM_UPDATED_QUEUE',
      QUEUE_NAMES.MENU_ITEM_UPDATED,
    );
  }

  menuItemUpdated(input: {
    restaurantId: string;
    menuItemId: string;
    oldUnitMinor: number;
    newUnitMinor: number;
    isAvailable: boolean;
  }): OutboxMessageInput {
    const eventId = randomUUID();
    const payload: MenuItemUpdatedEvent = {
      eventId,
      restaurantId: input.restaurantId,
      menuItemId: input.menuItemId,
      oldUnitMinor: input.oldUnitMinor,
      newUnitMinor: input.newUnitMinor,
      isAvailable: input.isAvailable,
      occurredAt: new Date().toISOString(),
    };
    return {
      eventId,
      eventName: EVENT_PATTERNS.MENU_ITEM_UPDATED,
      queue: this.menuItemUpdatedQueue,
      payload,
    };
  }
}
