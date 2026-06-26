// Scenario 6 (optional) — Soak. 100 VUs for 30-60 min running the main customer
// journey, to catch memory growth and connection/handle leaks over time.
//
// Run: DURATION=30m ./loadtest/run.sh scenarios/soak.js   (env: VUS, DURATION)

import journey from './customer-journey.js';
import { buildCatalog } from '../lib/catalog.js';
import { SLO } from '../lib/thresholds.js';
import { intEnv } from '../lib/config.js';

export const options = {
  scenarios: {
    soak: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 100),
      duration: __ENV.DURATION || '30m',
    },
  },
  thresholds: SLO,
};

export function setup() {
  return buildCatalog();
}

export default journey;
