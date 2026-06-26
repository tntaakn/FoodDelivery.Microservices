import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type DeliveryAssignedEvent,
  EVENT_PATTERNS,
  type OrderClosedEvent,
} from '@food-delivery/shared-events';
import { type OutboxMessageInput, QUEUE_NAMES } from '@food-delivery/shared-messaging';
import type { OrderStatus } from '@food-delivery/shared-types';
import type { Order } from '../../domain/order/order.entity';
import {
  toOrderCreatedEvent,
  toOrderStatusChangedEvent,
} from '../../features/orders/order-profile-events';

/**
 * Builds the Outbox rows for the integration events order-service emits, tagging
 * each with its destination queue. Handlers hand these to the repository, which
 * persists them in the same transaction as the Order change (transactional
 * outbox); the relay later publishes them. This replaces the old "best-effort
 * publish after commit" publishers — the dual-write hazard.
 *
 * The `eventId` minted here is STABLE: it is stored on the row and reused on
 * every (re)publish, so a relay redelivery is deduped by downstream consumers.
 */
@Injectable()
export class OrderOutboxFactory {
  private readonly userProfileQueue: string;
  private readonly chatLifecycleQueue: string;

  constructor(config: ConfigService) {
    this.userProfileQueue = config.get<string>(
      'RABBITMQ_USER_PROFILE_QUEUE',
      QUEUE_NAMES.USER_PROFILE,
    );
    this.chatLifecycleQueue = config.get<string>(
      'RABBITMQ_CHAT_LIFECYCLE_QUEUE',
      QUEUE_NAMES.CHAT_LIFECYCLE,
    );
  }

  orderCreated(order: Order): OutboxMessageInput {
    const eventId = randomUUID();
    return {
      eventId,
      eventName: EVENT_PATTERNS.ORDER_CREATED,
      queue: this.userProfileQueue,
      payload: toOrderCreatedEvent(order, eventId, new Date().toISOString()),
    };
  }

  orderStatusChanged(order: Order, previousStatus: OrderStatus): OutboxMessageInput {
    const eventId = randomUUID();
    return {
      eventId,
      eventName: EVENT_PATTERNS.ORDER_STATUS_CHANGED,
      queue: this.userProfileQueue,
      payload: toOrderStatusChangedEvent(
        order,
        previousStatus,
        eventId,
        new Date().toISOString(),
      ),
    };
  }

  deliveryAssigned(order: Order): OutboxMessageInput {
    const eventId = randomUUID();
    const payload: DeliveryAssignedEvent = {
      eventId,
      orderId: order.id,
      customerId: order.customerId,
      restaurantId: order.restaurantId,
      shipperId: order.assignedShipperId ?? '',
      shipperName: order.assignedShipperName ?? undefined,
      occurredAt: new Date().toISOString(),
    };
    return {
      eventId,
      eventName: EVENT_PATTERNS.DELIVERY_ASSIGNED,
      queue: this.chatLifecycleQueue,
      payload,
    };
  }

  orderClosed(order: Order): OutboxMessageInput {
    const eventId = randomUUID();
    const payload: OrderClosedEvent = {
      eventId,
      orderId: order.id,
      status: order.status as Extract<OrderStatus, 'COMPLETED' | 'CANCELLED'>,
      occurredAt: new Date().toISOString(),
    };
    return {
      eventId,
      eventName: EVENT_PATTERNS.ORDER_CLOSED,
      queue: this.chatLifecycleQueue,
      payload,
    };
  }
}
