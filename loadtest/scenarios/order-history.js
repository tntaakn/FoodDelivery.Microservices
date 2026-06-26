// Scenario 4 — Order-history read stress. VUs with large seeded history hammer
// GET /orders (and cursor-page it), validating the pagination fix + DB read
// behaviour. VUs map to lt-cust-00001..00020 (21-50 orders each).
//
// Run: ./loadtest/run.sh scenarios/order-history.js   (env: VUS, DURATION)

import { getOrders, think } from '../lib/flow.js';
import { tokenForVU } from '../lib/auth.js';
import { HISTORY_CUST_POOL, intEnv } from '../lib/config.js';

export const options = {
  scenarios: {
    history: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 50),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:GET /orders}': ['p(95)<800'],
  },
};

export default function () {
  // Map onto the big-history pool so every read returns a full page and exercises
  // the keyset cursor path.
  const token = tokenForVU(__VU, HISTORY_CUST_POOL);

  let page = getOrders(token, 20);
  let pages = 0;
  while (page.length === 20 && pages < 2) {
    page = getOrders(token, 20, page[page.length - 1].id);
    pages++;
  }
  think();
}
