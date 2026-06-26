// Custom metrics shared across scenarios.
//
// `async_lag` is the headline async metric: the wall-clock delay from
// POST /cart/checkout returning to the order becoming visible on GET /orders.
// It spans the outbox relay poll + RabbitMQ + the order-service consumer and is
// invisible to any single k6 HTTP timing, so we measure it by polling.

import { Trend, Counter } from 'k6/metrics';

export const asyncLag = new Trend('async_lag', true); // isTime => ms
export const asyncLagPolls = new Trend('async_lag_polls');

export const checkoutInitiated = new Counter('checkout_initiated');
export const ordersAppeared = new Counter('orders_appeared');
export const ordersTimedOut = new Counter('orders_not_visible_timeout');
export const paymentsFaked = new Counter('payments_fake_completed');
