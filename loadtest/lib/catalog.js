// Browse-catalog discovery, run once in setup() and shared with every VU.
//
// VUs must add REAL, AVAILABLE items: cart-service calls restaurant-service to
// validate restaurantId/menuItemId and resolve the authoritative price, so a
// made-up id is rejected. We discover the catalog from the PUBLIC restaurant API
// (the same reads the browse scenario stresses).

import http from 'k6/http';
import { check } from 'k6';
import { API } from './config.js';

/** Returns { restaurantIds: string[], items: {restaurantId, menuItemId, priceMinor}[] }. */
export function buildCatalog(opts) {
  const sampleRestaurants = (opts && opts.restaurants) || 40;
  const itemsPerRestaurant = (opts && opts.items) || 6;

  const res = http.get(`${API}/restaurants`, { tags: { name: 'GET /restaurants' } });
  check(res, { 'setup: restaurants 200': (r) => r.status === 200 });
  const restaurants = (res.json() || []).filter((r) => r.isActive);

  // Prefer the load-test catalog ([LT] ...); fall back to all active restaurants.
  const lt = restaurants.filter((r) => (r.name || '').startsWith('[LT]'));
  const pool = lt.length ? lt : restaurants;

  const picks = shuffle(pool).slice(0, sampleRestaurants);
  const items = [];
  for (const r of picks) {
    const m = http.get(`${API}/restaurants/${r.id}/menus`, {
      tags: { name: 'GET /restaurants/{id}/menus' },
    });
    if (m.status !== 200) continue;
    const menus = m.json() || [];
    let added = 0;
    for (const menu of menus) {
      for (const it of menu.items || []) {
        if (it.isAvailable) {
          items.push({ restaurantId: r.id, menuItemId: it.id, priceMinor: it.priceMinor });
          if (++added >= itemsPerRestaurant) break;
        }
      }
      if (added >= itemsPerRestaurant) break;
    }
  }

  check(null, { 'setup: catalog has items': () => items.length > 0 });
  return { restaurantIds: picks.map((r) => r.id), items };
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}
