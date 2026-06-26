// Scenario 7 — IdP micro-scenario. Characterises Keycloak separately from the
// business load.
//
// NOTE: the realm has directAccessGrantsEnabled=false, so ROPC (password grant)
// is disabled. Rather than change the realm (a security-relevant edit needing a
// volume reset), this is a NO-LOGIN probe: it measures the IdP's responsiveness
// under load via discovery + JWKS (which must 200) and the token endpoint (which
// is EXPECTED to 4xx — we assert it responds, and time it). This isolates IdP
// HTTP latency/throughput without forging a login path.
//
// Run: ./loadtest/run.sh scenarios/idp-token.js   (env: VUS, DURATION)

import http from 'k6/http';
import { check } from 'k6';
import { Trend } from 'k6/metrics';
import { KEYCLOAK_URL, REALM, intEnv } from '../lib/config.js';

const discoveryMs = new Trend('idp_discovery_ms', true);
const jwksMs = new Trend('idp_jwks_ms', true);
const tokenMs = new Trend('idp_token_ms', true);

export const options = {
  scenarios: {
    idp: {
      executor: 'constant-vus',
      vus: intEnv('VUS', 20),
      duration: __ENV.DURATION || '1m',
    },
  },
  thresholds: {
    idp_discovery_ms: ['p(95)<800'],
    idp_jwks_ms: ['p(95)<800'],
  },
};

const base = `${KEYCLOAK_URL}/realms/${REALM}`;

export default function () {
  const disc = http.get(`${base}/.well-known/openid-configuration`, {
    tags: { name: 'GET idp/discovery' },
  });
  check(disc, { 'discovery 200': (r) => r.status === 200 });
  discoveryMs.add(disc.timings.duration);

  const jwks = http.get(`${base}/protocol/openid-connect/certs`, {
    tags: { name: 'GET idp/certs' },
  });
  check(jwks, { 'jwks 200': (r) => r.status === 200 });
  jwksMs.add(jwks.timings.duration);

  // ROPC is disabled in this realm; we EXPECT a 4xx and assert the endpoint
  // responds (not a 5xx / dead), measuring its latency under load.
  const tok = http.post(
    `${base}/protocol/openid-connect/token`,
    { grant_type: 'password', client_id: 'food-delivery-web', username: 'loadtest', password: 'x' },
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      tags: { name: 'POST idp/token' },
    },
  );
  check(tok, { 'token endpoint responds (<500)': (r) => r.status > 0 && r.status < 500 });
  tokenMs.add(tok.timings.duration);
}
