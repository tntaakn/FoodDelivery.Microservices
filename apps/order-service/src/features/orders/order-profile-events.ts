import type {
  OrderCreatedEvent,
  OrderStatusChangedEvent,
} from '@food-delivery/shared-events';
import type { OrderStatus } from '@food-delivery/shared-types';
import { Order } from '../../domain/order/order.entity';
import type { AdminOrderView } from './order-board.view';

export function toOrderCreatedEvent(
  order: Order,
  eventId: string,
  occurredAt: string,
): OrderCreatedEvent {
  return {
    eventId,
    orderId: order.id,
    cartId: order.cartId,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    status: order.status,
    paymentMethod: order.paymentMethod,
    totalMinor: order.totalMinor,
    deliveryAddress: order.deliveryAddress,
    items: order.items.map((item) => item.toSnapshot()),
    occurredAt,
  };
}

export function toOrderStatusChangedEvent(
  order: Order,
  previousStatus: OrderStatus,
  eventId: string,
  occurredAt: string,
): OrderStatusChangedEvent {
  return {
    eventId,
    orderId: order.id,
    cartId: order.cartId,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    previousStatus,
    status: order.status,
    paymentMethod: order.paymentMethod,
    totalMinor: order.totalMinor,
    deliveryAddress: order.deliveryAddress,
    items: order.items.map((item) => item.toSnapshot()),
    occurredAt,
  };
}

export function orderBoardToStatusChangedEvent(
  view: AdminOrderView,
  previousStatus: OrderStatus,
  eventId: string,
  occurredAt: string,
): OrderStatusChangedEvent {
  return {
    eventId,
    orderId: view.id,
    cartId: view.cartId,
    customerId: view.customerId,
    restaurantId: view.restaurantId,
    previousStatus,
    status: view.status,
    paymentMethod: view.paymentMethod,
    totalMinor: view.totalMinor,
    deliveryAddress: view.deliveryAddress,
    items: view.items,
    occurredAt,
  };
}
