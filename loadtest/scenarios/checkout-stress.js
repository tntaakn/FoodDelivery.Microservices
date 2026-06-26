// Scenario 3 — Checkout / async-pipeline stress. Higher checkout ratio (every
// iteration checks out) to flood cart_checkout_queue; watch queue depth,
// consumer lag, outbox lag, and async_lag in Grafana.
//
// Run: ./loadtest/run.sh scenarios/checkout-stress.js
// Env: VUS, DURATION, PAYMENT_MODE. For the payment_completed queue too, run with
//      PAYMENT_MODE=vnpay and PAYMENT_FAKE_MODE=true on payment-service.

import {
  think,
  randomItem,
  clearCart,
  addToCart,
  checkout,
  pollOrderByCartId,
  fakeCompletePayment,
} from '../lib/flow.js';
import { buildCatalog } from '../lib/catalog.js';
import { tokenForVU } from '../lib/auth.js';
import { PAYMENT_MODE, DELIVERY_ADDRESS, intEnv } from '../lib/config.js';
import { SLO } from '../lib/thresholds.js';

export const options = {
  scenarios: {
    checkout: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 30),
      duration: __ENV.DURATION || '2m',
    },
  },
  thresholds: SLO,
};

export function setup() {
  return buildCatalog();
}

export default function (catalog) {
  const token = tokenForVU(__VU);

  clearCart(token); // fresh session — respect the cart's single-restaurant rule
  addToCart(token, randomItem(catalog), 1 + Math.floor(Math.random() * 3));

  const method =
    PAYMENT_MODE === 'vnpay'
      ? 'VNPAY'
      : PAYMENT_MODE === 'mixed'
        ? Math.random() < 0.5
          ? 'COD'
          : 'VNPAY'
        : 'COD';

  const result = checkout(token, method, DELIVERY_ADDRESS);
  if (result) {
    const order = pollOrderByCartId(token, result.cartId);
    if (order && method === 'VNPAY' && order.status === 'PENDING') {
      fakeCompletePayment(token, order.id, order.totalMinor);
    }
  }
  think();
}
