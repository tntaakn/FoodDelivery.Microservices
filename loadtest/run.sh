#!/usr/bin/env bash
# Dockerized k6 runner (Phase 3). Runs grafana/k6 in a throwaway container ON the
# compose network, so scripts reach the SUT and observability stack by service
# DNS (api-gateway:5000, prometheus:9090, keycloak:8080) with NOTHING installed
# on the host. Scripts are mounted read-only from ./loadtest.
#
# Usage:
#   ./loadtest/run.sh <script-under-loadtest/> [extra k6 args...]
#
# Examples:
#   ./loadtest/run.sh scenarios/browse-read.js
#   VUS=1 DURATION=20s ./loadtest/run.sh scenarios/customer-journey.js
#   PAYMENT_MODE=mixed ./loadtest/run.sh run-staged.js
#   K6_RW=1 ./loadtest/run.sh run-staged.js          # stream metrics to Prometheus
#
# Env knobs (all optional, sensible defaults):
#   BASE_URL                gateway URL          (default http://api-gateway:5000)
#   JWT_SECRET              gateway dev secret   (default dev-only-secret-change-me-2026)
#   KEYCLOAK_URL            IdP URL              (default http://keycloak:8080)
#   K6_NETWORK              docker network       (default fooddeliverymicroservices_food-delivery-net)
#   K6_IMAGE                k6 image             (default grafana/k6:latest)
#   K6_RW=1                 enable Prometheus remote-write output
#   K6_PROMETHEUS_RW_SERVER_URL  (default http://prometheus:9090/api/v1/write)
#   plus scenario knobs forwarded if set: VUS DURATION PAYMENT_MODE HOLD RAMP
#        TARGET DELIVERY_ADDRESS THINK_MIN THINK_MAX MAX_SEED_CUST HISTORY_CUST_POOL REALM
set -euo pipefail

SCRIPT="${1:?usage: run.sh <script under loadtest/> [k6 args...]}"
shift || true

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

NET="${K6_NETWORK:-fooddeliverymicroservices_food-delivery-net}"
IMG="${K6_IMAGE:-grafana/k6:latest}"

# Connection defaults (compose-network DNS).
BASE_URL="${BASE_URL:-http://api-gateway:5000}"
JWT_SECRET="${JWT_SECRET:-dev-only-secret-change-me-2026}"
KEYCLOAK_URL="${KEYCLOAK_URL:-http://keycloak:8080}"
RW_URL="${K6_PROMETHEUS_RW_SERVER_URL:-http://prometheus:9090/api/v1/write}"

if ! docker network inspect "$NET" >/dev/null 2>&1; then
  echo "ERROR: docker network '$NET' not found. Is the stack up?" >&2
  echo "       Override with K6_NETWORK=<name>; list with: docker network ls" >&2
  exit 1
fi

# Always-passed env.
ENV_ARGS=(
  -e "BASE_URL=$BASE_URL"
  -e "JWT_SECRET=$JWT_SECRET"
  -e "KEYCLOAK_URL=$KEYCLOAK_URL"
  -e "K6_PROMETHEUS_RW_SERVER_URL=$RW_URL"
  -e "K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),avg,max"
)

# Forward scenario knobs only if set in the host environment.
for v in VUS DURATION PAYMENT_MODE HOLD RAMP TARGET DELIVERY_ADDRESS \
         THINK_MIN THINK_MAX MAX_SEED_CUST HISTORY_CUST_POOL REALM; do
  if [[ -n "${!v:-}" ]]; then ENV_ARGS+=(-e "$v=${!v}"); fi
done

# Optional Prometheus remote-write output.
RW_ARGS=()
if [[ "${K6_RW:-0}" == "1" ]]; then
  RW_ARGS=(-o experimental-prometheus-rw)
fi

exec docker run --rm -i \
  --network "$NET" \
  -v "$DIR:/loadtest:ro" \
  "${ENV_ARGS[@]}" \
  "$IMG" run "${RW_ARGS[@]}" "/loadtest/$SCRIPT" "$@"
