// Phase 4 canonical BREAKPOINT run (Scenario 5): a continuous 0 -> 800+ ramp to
// find the knee where the SUT breaks. Aborts once the error rate crosses 5% (the
// knee), so the run stops shortly after the break instead of hammering a dead SUT.
//
//   ./loadtest/run.sh run-breakpoint.js                     # ramp to 900 over 15m
//   TARGET=1200 RAMP=20m ./loadtest/run.sh run-breakpoint.js
//   K6_RW=1 ./loadtest/run.sh run-breakpoint.js             # + Prometheus remote-write
//
// Read the knee in Grafana: the VU level where p95/error-rate inflects.

import journey from './scenarios/customer-journey.js';
import { buildCatalog } from './lib/catalog.js';
import { intEnv } from './lib/config.js';

export const options = {
  scenarios: {
    breakpoint: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [{ duration: __ENV.RAMP || '15m', target: intEnv('TARGET', 900) }],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    // The abort condition marks the knee; p95/async_lag are observed (no abort)
    // so the breaking curve is fully visible in Grafana up to the cutoff.
    http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '30s' }],
  },
};

export function setup() {
  return buildCatalog();
}

export default journey;
