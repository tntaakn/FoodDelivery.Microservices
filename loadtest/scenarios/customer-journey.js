// Scenario 2 — Customer journey (main). The core business flow, reused by
// run-staged.js for the canonical 100/200/500 staged run.
//
// Traffic mix per iteration (PLAN.md): browse 100%, add-to-cart ~40%,
// checkout ~15% (browse-heavy, realistic), with think-time between steps.
//
// Ad-hoc run (constant VUs): ./loadtest/run.sh scenarios/customer-journey.js
// Env: VUS, DURATION, PAYMENT_MODE (cod|vnpay|mixed).

import {
  think,
  browse,
  randomItem,
  clearCart,
  addToCart,
  checkout,
  pollOrderByCartId,
  fakeCompletePayment,
  getOrders,
} from '../lib/flow.js';
import { buildCatalog } from '../lib/catalog.js';
import { tokenForVU } from '../lib/auth.js';
import { PAYMENT_MODE, DELIVERY_ADDRESS, intEnv } from '../lib/config.js';
import { SLO } from '../lib/thresholds.js';

export const options = {
  scenarios: {
    journey: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 20),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: SLO,
};

export function setup() {
  return buildCatalog();
}

export default function (catalog) {
  const token = tokenForVU(__VU);

  // Browse (100%).
  browse(catalog);
  think();

  // Add to cart (~40% of iterations).
  if (Math.random() < 0.4) {
    clearCart(token); // fresh session — respect the cart's single-restaurant rule
    addToCart(token, randomItem(catalog), 1 + Math.floor(Math.random() * 3));
    think();

    // Checkout (~15% of iterations = ~37.5% of carts).
    if (Math.random() < 0.375) {
      const method = pickPaymentMethod();
      const result = checkout(token, method, DELIVERY_ADDRESS);
      if (result) {
        const order = pollOrderByCartId(token, result.cartId);
        if (order && method === 'VNPAY' && order.status === 'PENDING') {
          fakeCompletePayment(token, order.id, order.totalMinor);
        }
      }
      think();
      getOrders(token, 10);
    }
  }
}

function pickPaymentMethod() {
  if (PAYMENT_MODE === 'vnpay') return 'VNPAY';
  if (PAYMENT_MODE === 'mixed') return Math.random() < 0.5 ? 'COD' : 'VNPAY';
  return 'COD';
}
