// Central, env-driven config for the k6 load-test harness (Phase 3).
//
// k6 exposes container environment variables on __ENV (include-system-env-vars
// defaults to true), so loadtest/run.sh just `docker run -e VAR=...`s these and
// the scripts read them here. Defaults target the Dockerized-on-compose-network
// run mode (service DNS names), which is how run.sh invokes k6.

export const BASE_URL = __ENV.BASE_URL || 'http://api-gateway:5000';
export const API = `${BASE_URL}/api/v1`;

// Gateway dev-token secret (docs/adr/0001). Default = the compose value.
export const JWT_SECRET = __ENV.JWT_SECRET || 'dev-only-secret-change-me-2026';

// Keycloak (only used by the IdP micro-scenario).
export const KEYCLOAK_URL = __ENV.KEYCLOAK_URL || 'http://keycloak:8080';
export const REALM = __ENV.REALM || 'food-delivery';

// VU identity pool. Phase 2 seeded lt-cust-00001 .. lt-cust-00500.
export const MAX_SEED_CUST = intEnv('MAX_SEED_CUST', 500);
// lt-cust-00001 .. lt-cust-00020 carry a large order history (21-50 orders),
// used by the order-history scenario to stress the GET /orders pagination fix.
export const HISTORY_CUST_POOL = intEnv('HISTORY_CUST_POOL', 20);

// Payment path for journey/checkout scenarios: cod | vnpay | mixed.
// COD reaches COOKING with no payment step (works with PAYMENT_FAKE_MODE off).
// VNPAY needs PAYMENT_FAKE_MODE=true to complete (docs/adr/0002).
export const PAYMENT_MODE = (__ENV.PAYMENT_MODE || 'cod').toLowerCase();

export const DELIVERY_ADDRESS =
  __ENV.DELIVERY_ADDRESS || '123 Load Test St, District 1, HCMC';

// Think-time between steps (seconds).
export const THINK_MIN = floatEnv('THINK_MIN', 0.5);
export const THINK_MAX = floatEnv('THINK_MAX', 2.0);

export function intEnv(name, def) {
  const v = parseInt(__ENV[name], 10);
  return Number.isFinite(v) ? v : def;
}

export function floatEnv(name, def) {
  const v = parseFloat(__ENV[name]);
  return Number.isFinite(v) ? v : def;
}
