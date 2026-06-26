// Phase 4 canonical STAGED run: the main customer journey ramped through the
// 100 -> 200 -> 500 plateaus with 4-min holds, so each level yields stable
// percentiles to read in Grafana.
//
//   ./loadtest/run.sh run-staged.js                         # full run
//   K6_RW=1 ./loadtest/run.sh run-staged.js                 # + Prometheus remote-write
//   HOLD=1m RAMP=15s ./loadtest/run.sh run-staged.js        # quick shape check
//   PAYMENT_MODE=mixed ./loadtest/run.sh run-staged.js      # (needs PAYMENT_FAKE_MODE=true)
//
// Reuses the journey iteration body and setup; only the executor differs.

import journey from './scenarios/customer-journey.js';
import { buildCatalog } from './lib/catalog.js';
import { SLO } from './lib/thresholds.js';

const HOLD = __ENV.HOLD || '4m';
const RAMP = __ENV.RAMP || '30s';

export const options = {
  scenarios: {
    staged: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: RAMP, target: 100 },
        { duration: HOLD, target: 100 },
        { duration: RAMP, target: 200 },
        { duration: HOLD, target: 200 },
        { duration: RAMP, target: 500 },
        { duration: HOLD, target: 500 },
        { duration: RAMP, target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: SLO,
};

export function setup() {
  return buildCatalog();
}

export default journey;
