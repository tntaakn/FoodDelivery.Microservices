// Scenario 1 — Browse-read (public). List restaurants + view a random menu.
// Stresses restaurant-service reads + Postgres. No token.
//
// Run: ./loadtest/run.sh scenarios/browse-read.js   (env: VUS, DURATION)

import http from 'k6/http';
import { check } from 'k6';
import { API, intEnv } from '../lib/config.js';
import { buildCatalog } from '../lib/catalog.js';
import { think } from '../lib/flow.js';

export const options = {
  scenarios: {
    browse: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 50),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:GET /restaurants}': ['p(95)<800'],
    'http_req_duration{name:GET /restaurants/{id}/menus}': ['p(95)<800'],
  },
};

export function setup() {
  return buildCatalog();
}

export default function (catalog) {
  const list = http.get(`${API}/restaurants`, { tags: { name: 'GET /restaurants' } });
  check(list, { 'restaurants 200': (r) => r.status === 200 });

  const rid = catalog.restaurantIds[Math.floor(Math.random() * catalog.restaurantIds.length)];
  const menus = http.get(`${API}/restaurants/${rid}/menus`, {
    tags: { name: 'GET /restaurants/{id}/menus' },
  });
  check(menus, { 'menus 200': (r) => r.status === 200 });
  think();
}
