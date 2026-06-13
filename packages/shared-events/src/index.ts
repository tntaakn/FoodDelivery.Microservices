/**
 * Event contracts that cross service boundaries via RabbitMQ.
 * These are the source of truth for both publishers and consumers — change them
 * carefully and version when the shape must evolve.
 */
import type { LineItem } from '@food-delivery/shared-types';

/** Routing keys / patterns used on the message broker. */
export const EVENT_PATTERNS = {
  CART_CHECKOUT: 'cart.checkout',
  ORDER_CREATED: 'order.created',
} as const;

/**
 * Emitted by cart-service on checkout. Consumed by order-service to create an Order.
 */
export interface CartCheckoutEvent {
  cartId: string;
  customerId: string;
  restaurantId: string;
  items: LineItem[];
  /** Total in minor units (e.g. VND). */
  totalMinor: number;
  /** ISO-8601 timestamp set by the publisher. */
  occurredAt: string;
}

/**
 * Emitted by order-service once an Order has been persisted.
 */
export interface OrderCreatedEvent {
  orderId: string;
  customerId: string;
  restaurantId: string;
  totalMinor: number;
  occurredAt: string;
}
