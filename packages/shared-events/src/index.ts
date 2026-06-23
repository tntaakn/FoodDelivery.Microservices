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
import type { LineItem, PaymentMethod } from '@food-delivery/shared-types';

/** Routing keys / patterns used on the message broker. */
export const EVENT_PATTERNS = {
  CART_CHECKOUT: 'cart.checkout',
  PAYMENT_COMPLETED: 'payment.completed',
  ORDER_CREATED: 'order.created',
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
 * a successful payment. Consumed by order-service to release the order to COOKING.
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
 * Emitted by order-service once an Order has been persisted (initial PENDING state).
 */
export interface OrderCreatedEvent {
  eventId: string;
  orderId: string;
  /** The originating cart — lets consumers/sagas correlate back to the checkout. */
  cartId: string;
  customerId: string;
  restaurantId: string;
  /** Total in integer VND (see "Money" convention above). */
  totalMinor: number;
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
