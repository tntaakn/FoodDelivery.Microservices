# Load tests authenticate with self-signed HS256 dev tokens, not Keycloak

## Status

accepted

## Context

The api-gateway verifies bearer tokens in two steps (`jwt-auth.middleware.ts`):
`verifyDevToken` (HS256 with the shared `JWT_SECRET`) runs first, and only if it
fails does it fall back to `verifyKeycloakToken` (RS256 via JWKS). The Keycloak
realm has `directAccessGrantsEnabled: false` and only 7 sample users, and the
real login is browser-based Authorization-Code + PKCE — none of which can be
driven cleanly for hundreds of concurrent virtual users.

## Decision

The main load-test scenarios mint their own HS256 tokens signed with
`JWT_SECRET`, one unique `sub` (`lt-cust-NNNNN`) per virtual user, and send them
as `Authorization: Bearer`. The gateway accepts them through the existing
`verifyDevToken` path. Keycloak is exercised only by a small, separate scenario
that hits its `/token` endpoint to characterise the identity provider on its own.

## Considered Options

- **Keycloak ROPC (password grant)** — most production-faithful, but requires
  enabling direct access grants on a test client, seeding hundreds of users, and
  refreshing tokens every 300s (the access-token lifespan), and risks making
  Keycloak itself the confounding bottleneck of every business measurement.
- **Self-signed dev tokens (chosen)** — zero IdP setup, no token-expiry handling,
  each VU is a distinct customer identity, and the IdP never skews the results.

## Consequences

- The main results do NOT measure the Keycloak login path; that is intentional
  and is covered separately by the IdP micro-scenario.
- This relies on the dev-token bypass existing in the gateway. That bypass and
  the shared `JWT_SECRET` are a real security exposure — anyone holding the
  secret can forge any identity. It must be disabled (or the secret rotated and
  the HS256 path removed) before any non-local deployment. This ADR documents
  that the load test depends on a path that should not survive to production.
