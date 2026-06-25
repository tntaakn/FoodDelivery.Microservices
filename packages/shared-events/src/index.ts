/**
 * Event contracts that cross service boundaries via RabbitMQ.
 * These are the source of truth for both publishers and consumers — change them
 * carefully and version when the shape must evolve.
 *
 * Conventions used throughout:
 * - **Money** — every `*Minor` field is an integer amount in **VND**, the
 *   platform's single currency. VND has no sub-unit, so the value equals whole
 *   VND (there is no fractional part). If multi-currency is ever needed, add an
 *   explicit ISO-4217 `currency` field rather than reinterpreting these ints.
 * - **`customerId`** — always the authenticated user, i.e. the gateway's verified
 *   JWT `sub` (forwarded downstream as the `x-user-id` header). Services MUST set
 *   it from that trusted header, NEVER from a client-supplied request body.
 * - **`occurredAt`** — ISO-8601 UTC timestamp set by the publisher
 *   (e.g. `2026-06-13T15:04:05.000Z`).
 * - **`eventId`** — UUID v4, unique per *emission*. It de-dupes broker
 *   *redeliveries* of the SAME message (transport-level at-most-once). It does
 *   NOT protect against a publisher emitting two messages for one business
 *   action — for that, dedupe on the business key noted on each event.
 */
import type { LineItem, OrderStatus, PaymentMethod } from '@food-delivery/shared-types';

/** Routing keys / patterns used on the message broker. */
export const EVENT_PATTERNS = {
  CART_CHECKOUT: 'cart.checkout',
  PAYMENT_COMPLETED: 'payment.completed',
  DELIVERY_ASSIGNED: 'delivery.assigned',
  ORDER_CLOSED: 'order.closed',
  ORDER_CREATED: 'order.created',
  ORDER_STATUS_CHANGED: 'order.status.changed',
  MENU_ITEM_UPDATED: 'menu.item.updated',
} as const;

/**
 * Emitted by cart-service on checkout. Consumed by order-service to create an Order.
 *
 * Idempotency: `eventId` guards broker redeliveries; **`cartId` is the business
 * dedup key** — order-service should enforce one Order per `cartId` (e.g. a unique
 * constraint) so a publisher retry with a fresh `eventId` cannot create a 2nd order.
 */
export interface CartCheckoutEvent {
  eventId: string;
  /** The originating cart — the business idempotency key for order creation. */
  cartId: string;
  customerId: string;
  restaurantId: string;
  items: LineItem[];
  /** Total in integer VND (see "Money" convention above). */
  totalMinor: number;
  /** Where the order should be delivered. */
  deliveryAddress: string;
  /** Payment method chosen by the customer at checkout. */
  paymentMethod: PaymentMethod;
  /** Best-effort client IP for payment providers that require it. */
  customerIp?: string;
  /** ISO-8601 UTC timestamp set by the publisher. */
  occurredAt: string;
}

/**
 * Emitted by payment-service after a trusted payment provider callback confirms
 * a successful payment. Consumed by order-service to release the order to COOKING
 * (the restaurant preparing state).
 */
export interface PaymentCompletedEvent {
  eventId: string;
  orderId: string;
  provider: 'VNPAY';
  /** Amount confirmed by the provider, in integer VND. */
  amountMinor: number;
  providerTransactionId: string;
  bankCode?: string;
  /** Provider payment timestamp, when available, as ISO-8601 UTC. */
  paidAt?: string;
  /** ISO-8601 UTC timestamp set by payment-service. */
  occurredAt: string;
}

/**
 * Emitted by order-service when a shipper claims an order.
 * Consumed by chat-service to open the two allowed order-scoped conversations:
 * shipper/customer and shipper/restaurant.
 *
 * Idempotency: `(orderId, kind)` is the business dedup key in chat-service.
 */
export interface DeliveryAssignedEvent {
  eventId: string;
  orderId: string;
  customerId: string;
  restaurantId: string;
  shipperId: string;
  shipperName?: string;
  occurredAt: string;
}

/**
 * Emitted by order-service when an order reaches a terminal status.
 * Consumed by chat-service to close all conversations for the order.
 *
 * Idempotency: closing by `orderId` is naturally idempotent.
 */
export interface OrderClosedEvent {
  eventId: string;
  orderId: string;
  status: Extract<OrderStatus, 'COMPLETED' | 'CANCELLED'>;
  occurredAt: string;
}

/**
 * Emitted by order-service once an Order has been persisted.
 *
 * Consumers that maintain user history can store this as a compact immutable-ish
 * snapshot. `status` is the persisted status at creation time: COD orders may
 * already be COOKING/preparing, while VNPAY orders stay PENDING until payment completes.
 */
export interface OrderCreatedEvent {
  eventId: string;
  orderId: string;
  /** The originating cart — lets consumers/sagas correlate back to the checkout. */
  cartId: string;
  customerId: string;
  restaurantId: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  /** Total in integer VND (see "Money" convention above). */
  totalMinor: number;
  /** Where the order should be delivered. */
  deliveryAddress: string;
  /** Frozen order lines at checkout time. */
  items: LineItem[];
  /** ISO-8601 UTC timestamp set by the publisher. */
  occurredAt: string;
}

/**
 * Emitted by order-service after an Order status change is persisted.
 *
 * The payload repeats the compact order snapshot instead of only the delta. This
 * lets read-model consumers upsert idempotently and recover if they missed the
 * original order.created event in a local dev reset.
 */
export interface OrderStatusChangedEvent {
  eventId: string;
  orderId: string;
  cartId: string;
  customerId: string;
  restaurantId: string;
  previousStatus: OrderStatus;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  /** Total in integer VND (see "Money" convention above). */
  totalMinor: number;
  /** Where the order should be delivered. */
  deliveryAddress: string;
  /** Frozen order lines at checkout time. */
  items: LineItem[];
  /** ISO-8601 UTC timestamp set by the publisher. */
  occurredAt: string;
}

/**
 * Emitted by restaurant-service when a menu item's price/availability changes.
 * Lets downstream contexts (e.g. cart-service) revalidate items already in a cart.
 */
export interface MenuItemUpdatedEvent {
  eventId: string;
  restaurantId: string;
  menuItemId: string;
  /** Previous unit price in integer VND. */
  oldUnitMinor: number;
  /** New unit price in integer VND. */
  newUnitMinor: number;
  isAvailable: boolean;
  /** ISO-8601 UTC timestamp set by the publisher. */
  occurredAt: string;
}
