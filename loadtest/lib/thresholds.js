// SLO thresholds (k6 pass/fail). Starting points from PLAN.md; tune after the
// baseline run. Per-endpoint thresholds use tagged sub-metrics, which is why
// every request in lib/flow.js carries an explicit `name` tag.

export const SLO = {
  http_req_failed: ['rate<0.01'],

  // Read endpoints p95 < 800ms.
  'http_req_duration{name:GET /restaurants}': ['p(95)<800'],
  'http_req_duration{name:GET /restaurants/{id}/menus}': ['p(95)<800'],
  'http_req_duration{name:GET /orders}': ['p(95)<800'],

  // Write / checkout p95 < 1500ms.
  'http_req_duration{name:POST /cart/items}': ['p(95)<1500'],
  'http_req_duration{name:POST /cart/checkout}': ['p(95)<1500'],

  // checkout -> order visible p95 < 5s.
  async_lag: ['p(95)<5000'],
};
