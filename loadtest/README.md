# loadtest/ — k6 harness (Phase 3)

Grafana k6 load test for the FoodDelivery SUT (the dockerized backend behind the
api-gateway). Drives the full async state machine with self-signed dev tokens
(no Keycloak — see `docs/adr/0001`) and a stubbed VNPay (`docs/adr/0002`).

k6 is **not installed on the host**. Everything runs through `run.sh`, which
launches `grafana/k6` in a throwaway container **on the compose network**, so
scripts reach the SUT by service DNS (`api-gateway:5000`, `prometheus:9090`,
`keycloak:8080`). Nothing to install.

## Prerequisites

The backend + observability overlay must be up, and the load-test seed applied:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build
pnpm db:seed:all        # ~1000 rows/DB tied to lt-cust-00001..00500 (Phase 2)
```

## Run

```bash
./loadtest/run.sh <script-under-loadtest/> [extra k6 args...]
```

| Command | What it does |
| --- | --- |
| `./loadtest/run.sh scenarios/browse-read.js` | Scenario 1 — public browse reads |
| `./loadtest/run.sh scenarios/customer-journey.js` | Scenario 2 — main journey (browse/add/checkout mix) |
| `./loadtest/run.sh scenarios/checkout-stress.js` | Scenario 3 — flood `cart_checkout_queue` |
| `./loadtest/run.sh scenarios/order-history.js` | Scenario 4 — hammer `GET /orders` (pagination) |
| `./loadtest/run.sh run-breakpoint.js` | Scenario 5 — continuous ramp to the knee |
| `DURATION=30m ./loadtest/run.sh scenarios/soak.js` | Scenario 6 (optional) — soak |
| `./loadtest/run.sh scenarios/idp-token.js` | Scenario 7 — IdP responsiveness probe |
| `./loadtest/run.sh run-staged.js` | **Phase 4 canonical staged run** (100/200/500, 4-min holds) |

### Quick smoke (1 VU, end-to-end)

```bash
VUS=1 DURATION=20s ./loadtest/run.sh scenarios/checkout-stress.js
```

Green = dev tokens accepted by the gateway, and the full async pipeline
(checkout → order visible) works with `async_lag` recorded.

## Stream metrics to Prometheus / Grafana

Add `K6_RW=1` to send live k6 metrics (p90/95/99, RPS, errors, `async_lag`) to
Prometheus via remote-write (the receiver is enabled in the overlay):

```bash
K6_RW=1 ./loadtest/run.sh run-staged.js
```

Then watch Grafana (`http://localhost:3004`, admin/admin) — the k6 series appear
as `k6_*` metrics alongside the System Overview / Service RED dashboards.

## Env knobs

All optional; defaults target the Dockerized-on-compose-network run mode.

| Var | Default | Meaning |
| --- | --- | --- |
| `BASE_URL` | `http://api-gateway:5000` | gateway URL |
| `JWT_SECRET` | `dev-only-secret-change-me-2026` | gateway dev-token secret (`docs/adr/0001`) |
| `KEYCLOAK_URL` | `http://keycloak:8080` | IdP (idp-token scenario only) |
| `VUS` | per-scenario | constant-VU count for ad-hoc scenario runs |
| `DURATION` | per-scenario | constant-VU run length |
| `PAYMENT_MODE` | `cod` | `cod` \| `vnpay` \| `mixed` (vnpay/mixed need `PAYMENT_FAKE_MODE=true`) |
| `HOLD` / `RAMP` | `4m` / `30s` | per-plateau hold / ramp for `run-staged.js` |
| `TARGET` / `RAMP` | `900` / `15m` | peak / ramp duration for `run-breakpoint.js` |
| `K6_RW` | `0` | `1` → Prometheus remote-write output |
| `K6_NETWORK` | `fooddeliverymicroservices_food-delivery-net` | docker network to join |
| `K6_IMAGE` | `grafana/k6:latest` | k6 image |

## Exercising the VNPay / payment_completed branch

The main journey defaults to COD (reaches COOKING with no payment step, so it
works with `PAYMENT_FAKE_MODE` OFF). To also drive the `payment_completed` queue,
turn fake mode on and pick a VNPAY-bearing mode:

```bash
PAYMENT_FAKE_MODE=true docker compose up -d payment-service          # flip ON
PAYMENT_MODE=mixed ./loadtest/run.sh run-staged.js
docker compose up -d payment-service                                 # restore OFF (safe default)
```

## SLO thresholds (`lib/thresholds.js`)

- `http_req_failed` rate < 1%
- read endpoints (`/restaurants*`, `/orders`) p95 < 800ms
- write/checkout (`/cart/items`, `/cart/checkout`) p95 < 1500ms
- `async_lag` (checkout → order visible) p95 < 5s

## Layout

```
loadtest/
  run.sh                 # Dockerized k6 runner (compose-network DNS)
  run-staged.js          # Phase 4 staged 100/200/500 (reuses the journey)
  run-breakpoint.js      # Phase 4 breakpoint ramp to the knee
  lib/
    config.js            # env-driven config (__ENV)
    auth.js              # HS256 dev-token minting per VU (sub = lt-cust-NNNNN)
    metrics.js           # custom metrics incl. async_lag
    catalog.js           # setup() browse-catalog discovery (real available items)
    flow.js              # shared journey steps (tagged per-endpoint)
    thresholds.js        # SLO pass/fail
  scenarios/
    browse-read.js  customer-journey.js  checkout-stress.js
    order-history.js  soak.js  idp-token.js
  results/phase4/        # Phase 4 run data + collection tooling (see its README.md)
```
