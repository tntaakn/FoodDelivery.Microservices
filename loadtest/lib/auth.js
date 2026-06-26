// Dev-token signing per VU (docs/adr/0001).
//
// Mints an HS256 JWT the gateway accepts via its verifyDevToken path BEFORE it
// tries Keycloak — so hundreds of VUs authenticate without the IdP. One unique
// `sub` per VU (lt-cust-NNNNN), matching the Phase 2 seed identities.

import crypto from 'k6/crypto';
import encoding from 'k6/encoding';
import { JWT_SECRET, MAX_SEED_CUST } from './config.js';

const tokenCache = {};

/** Mint an HS256 dev token. Header+payload+signature, all base64url (no pad). */
export function mintDevToken(sub, roles) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub,
    roles: roles || ['customer'],
    iat: now,
    // Long-lived so a soak run never expires a token mid-test; the gateway does
    // not require exp, this is just realism.
    exp: now + 6 * 3600,
  };
  const signingInput =
    encoding.b64encode(JSON.stringify(header), 'rawurl') +
    '.' +
    encoding.b64encode(JSON.stringify(payload), 'rawurl');
  const signature = crypto.hmac('sha256', JWT_SECRET, signingInput, 'base64rawurl');
  return `${signingInput}.${signature}`;
}

/** Map a VU number to a seeded customer identity (lt-cust-NNNNN). */
export function custIdForVU(vu, pool) {
  const span = pool || MAX_SEED_CUST;
  const n = ((vu - 1) % span) + 1;
  return 'lt-cust-' + String(n).padStart(5, '0');
}

/** Cached dev token for the current VU (cheap, but minted once per VU/pool). */
export function tokenForVU(vu, pool) {
  const key = `${vu}:${pool || ''}`;
  if (!tokenCache[key]) {
    tokenCache[key] = mintDevToken(custIdForVU(vu, pool), ['customer']);
  }
  return tokenCache[key];
}

export function authHeaders(token) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
}
