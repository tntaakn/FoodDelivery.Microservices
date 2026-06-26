// Shared journey steps. Every request carries an explicit `name` tag so k6 (and
// Prometheus remote-write) group by endpoint instead of exploding cardinality on
// the random ids in the path — and so the per-endpoint SLO thresholds bind.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, THINK_MIN, THINK_MAX } from './config.js';
import { authHeaders } from './auth.js';
import {
  asyncLag,
  asyncLagPolls,
  checkoutInitiated,
  ordersAppeared,
  ordersTimedOut,
  paymentsFaked,
} from './metrics.js';

export function think() {
  sleep(THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN));
}

/** List restaurants + view one random restaurant's menu. Returns the restaurantId. */
export function browse(catalog) {
  const list = http.get(`${API}/restaurants`, { tags: { name: 'GET /restaurants' } });
  check(list, { 'restaurants 200': (r) => r.status === 200 });

  const rid = catalog.restaurantIds[Math.floor(Math.random() * catalog.restaurantIds.length)];
  const menus = http.get(`${API}/restaurants/${rid}/menus`, {
    tags: { name: 'GET /restaurants/{id}/menus' },
  });
  check(menus, { 'menus 200': (r) => r.status === 200 });
  return rid;
}

export function randomItem(catalog) {
  return catalog.items[Math.floor(Math.random() * catalog.items.length)];
}

/**
 * Clear any leftover cart, so each shopping attempt starts a fresh session. The
 * Cart enforces a single-restaurant rule: without this, a VU that added an item
 * in a prior iteration but did NOT check out would 4xx when the next iteration
 * adds from a different restaurant — a self-inflicted error that would pollute
 * the load-test error rate. Clearing an empty cart is a harmless 204.
 */
export function clearCart(token) {
  const res = http.del(`${API}/cart`, null, {
    ...authHeaders(token),
    tags: { name: 'DELETE /cart' },
  });
  check(res, { 'clear-cart 204': (r) => r.status === 204 });
  return res;
}

export function addToCart(token, item, qty) {
  const res = http.post(
    `${API}/cart/items`,
    JSON.stringify({
      restaurantId: item.restaurantId,
      menuItemId: item.menuItemId,
      quantity: qty || 1,
    }),
    { ...authHeaders(token), tags: { name: 'POST /cart/items' } },
  );
  check(res, { 'add-to-cart 200': (r) => r.status === 200 });
  return res;
}

/** POST /cart/checkout (202 Accepted). Returns the CheckoutResult or null. */
export function checkout(token, paymentMethod, address) {
  const res = http.post(
    `${API}/cart/checkout`,
    JSON.stringify({ deliveryAddress: address, paymentMethod }),
    { ...authHeaders(token), tags: { name: 'POST /cart/checkout' } },
  );
  const ok = check(res, { 'checkout 202': (r) => r.status === 202 });
  if (ok) checkoutInitiated.add(1);
  return res.status === 202 ? res.json() : null;
}

/**
 * Poll GET /orders until the order for `cartId` is visible, recording async_lag.
 * Returns the order summary (id, totalMinor, status, ...) or null on timeout.
 */
export function pollOrderByCartId(token, cartId, opts) {
  const timeoutMs = (opts && opts.timeoutMs) || 15000;
  const intervalMs = (opts && opts.intervalMs) || 500;
  const start = Date.now();
  let polls = 0;

  while (Date.now() - start < timeoutMs) {
    polls++;
    const res = http.get(`${API}/orders?limit=20`, {
      ...authHeaders(token),
      tags: { name: 'GET /orders' },
    });
    if (res.status === 200) {
      const arr = res.json() || [];
      const found = arr.find((o) => o.cartId === cartId);
      if (found) {
        asyncLag.add(Date.now() - start);
        asyncLagPolls.add(polls);
        ordersAppeared.add(1);
        return found;
      }
    }
    sleep(intervalMs / 1000);
  }

  ordersTimedOut.add(1);
  return null;
}

/**
 * TEST-ONLY VNPay completion (docs/adr/0002). 404 when PAYMENT_FAKE_MODE is off
 * (fail-closed) — that is NOT a harness error, so we accept it.
 */
export function fakeCompletePayment(token, orderId, amountMinor) {
  const res = http.post(
    `${API}/payments/fake-complete`,
    JSON.stringify({ orderId, amountMinor }),
    { ...authHeaders(token), tags: { name: 'POST /payments/fake-complete' } },
  );
  check(res, { 'fake-complete 2xx or 404': (r) => r.status < 300 || r.status === 404 });
  if (res.status < 300) paymentsFaked.add(1);
  return res;
}

export function getOrders(token, limit, cursor) {
  const q = `?limit=${limit || 20}` + (cursor ? `&cursor=${cursor}` : '');
  const res = http.get(`${API}/orders${q}`, {
    ...authHeaders(token),
    tags: { name: 'GET /orders' },
  });
  check(res, { 'orders 200': (r) => r.status === 200 });
  return res.status === 200 ? res.json() : [];
}

export function getMe(token) {
  const res = http.get(`${API}/users/me`, {
    ...authHeaders(token),
    tags: { name: 'GET /users/me' },
  });
  check(res, { 'users/me 200': (r) => r.status === 200 });
  return res;
}
