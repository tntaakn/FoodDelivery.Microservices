# PLAN — Monitoring, Observability & Load Testing

Last updated: 2026-06-26

This file was rewritten on 2026-06-26 to cover ONE initiative: building a
monitoring/observability stack and load-testing the FoodDelivery microservices
to find, explain, and fix bottlenecks. The previous feature roadmap was retired
by user decision. Vocabulary and locked decisions are in
`CONTEXT.md > Observability And Load Testing`; the two test-only security
bypasses are in `docs/adr/0001` and `docs/adr/0002`.

## Goal

Drive the dockerized backend (through the api-gateway) with Grafana k6 at
100 -> 200 -> 500 concurrent virtual users, each with its own access token, and
use a Prometheus + Grafana stack to answer:

1. Where is the bottleneck across the full flow (which service + endpoint)?
2. What causes it (which knob, which resource)?
3. Did the fix work (before -> after on the key metrics)?

Key metrics: **p90/p95/p99 latency**, throughput (RPS), error rate, **CPU%** and
**memory** per container, Postgres connections/locks, RabbitMQ queue depth +
consumer lag, and **async lag** (checkout -> order visible).

## Methodology

Fix-first, by user decision: bottleneck points are turned into **env knobs** with
sensible tuned defaults BUT kept flippable to the naive value, so a before/after
is still possible if the report wants one. After the fixes are in, build the
stack, then run baseline -> analyse -> (optionally) flip a knob to demonstrate a
cause -> re-run.

## Locked decisions

See `CONTEXT.md > Observability And Load Testing > Locked decisions` for the
authoritative list. In short: stubbed-VNPay full state machine; hybrid token
strategy (dev-token HS256 main + Keycloak `/token` micro-scenario); ~1000 rows/DB
tied to VU identities; Tier-2 observability (infra + per-service RED, no tracing);
one staged run + one breakpoint run; `PAYMENT_FAKE_MODE` off by default.

## Tools

| Concern | Tool | Notes |
| --- | --- | --- |
| Load generation | **Grafana k6** | scenarios in `loadtest/`, dev-token signing in `setup()` |
| Metrics TSDB | **Prometheus** | single store for all sources |
| Dashboards | **Grafana** | provisioned datasource + dashboards |
| Container CPU/Mem | **cAdvisor** | per-container, maps to each service |
| Host metrics | **node-exporter** | host CPU/mem/disk/net headroom |
| Postgres metrics | **postgres-exporter** | connections, locks, tx, slow queries (x4 DBs) |
| Redis metrics | **redis-exporter** | cart-redis ops/memory |
| RabbitMQ metrics | **rabbitmq_prometheus** plugin | queue depth, publish/ack rate, unacked |
| k6 -> Prometheus | **Prometheus remote write** | live k6 p90/95/99, RPS, errors in Grafana |
| Per-service RED | **prom-client** in NestJS | `/metrics` per service, scraped by Prometheus |
| (rejected) tracing | OpenTelemetry + Tempo/Jaeger | out of scope; revisit if span-level needed |

## Execution plan (phased)

### Phase 0 — Bottleneck fixes as knobs — ✅ DONE (2026-06-26)

Turned every high-impact bottleneck into a tunable env knob (new sensible default,
flippable back) and fixed the one genuine defect. Implemented via the
`${KNOB:-tuned}` interpolation pattern in `docker-compose.yml`, so the default is
the tuned value and a knob flips to its naive value through a shell env var
WITHOUT editing tracked files (e.g. `RABBITMQ_PREFETCH=1 docker compose up -d`).

| Point | Where | Today | Change | Knob |
| --- | --- | --- | --- | --- |
| Async drain throttle | order/chat/user-profile consumers | `RABBITMQ_PREFETCH=1` | raise default (e.g. 16) | `RABBITMQ_PREFETCH` |
| Event publish latency | restaurant + order outbox relay | `OUTBOX_POLL_INTERVAL_MS=2000` | lower default (e.g. 500) | `OUTBOX_POLL_INTERVAL_MS` |
| DB pool exhaustion | all Prisma services | no `connection_limit` | set explicit default | `DB_CONNECTION_LIMIT` (-> DATABASE_URL) |
| Horizontal scaling | order/restaurant services | 1 replica | **deferred to Phase 4** (not a default-tuned knob) | `docker-compose.scale.yml` override |
| Unbounded read (defect) | `GET /orders` | `findMany` no limit | add `?limit=&cursor=`, default 20 | `ORDERS_PAGE_DEFAULT` / `ORDERS_PAGE_MAX` |

Left as-is (measured, not auto-fixed): the cart add-item synchronous price hop to
restaurant-service (it enforces server-authoritative price — caching it would
change correctness, so it stays a measured hop), and `apply-menu-item-update`'s
all-carts loop (not on the customer hot path).

Also in Phase 0: added `PAYMENT_FAKE_MODE` (off by default) + a test-only complete
endpoint to payment-service (`docs/adr/0002`).

Horizontal scaling was **deferred to Phase 4**: making order/restaurant `--scale`-able
requires dropping their `container_name` + fixed host ports (5001/5003), which breaks
the documented `curl localhost:5003` and `docker exec …-container` debugging. It is
also not a default-tuned knob (1 replica is the correct baseline). It will be a
separate `docker-compose.scale.yml` override used only during the scaling experiment.

Pagination on `GET /orders` kept the **response shape unchanged** (bare
`OrderSummaryView[]`, newest-first) precisely so the customer app is not broken:
`OrdersPage` renders the array as-is and `CartPage`'s post-checkout poll-by-`cartId`
still finds the new order (it is always within the first page). `?limit=`/`?cursor=`
were added on top for the load test; `take` is the actual defect fix (bounds the read).

**What shipped (files):**

- `docker-compose.yml` — `RABBITMQ_PREFETCH=${…:-16}` (cart/order/chat/user-profile),
  `OUTBOX_POLL_INTERVAL_MS=${…:-500}` (restaurant/order),
  `&connection_limit=${DB_CONNECTION_LIMIT:-20}` on the 4 Prisma `DATABASE_URL`s,
  `ORDERS_PAGE_DEFAULT=${…:-20}` / `ORDERS_PAGE_MAX=${…:-100}` (order),
  `PAYMENT_FAKE_MODE=${…:-false}` (payment).
- `apps/order-service/src/features/orders/get-orders/{controller,query,handler}.ts`
  — `?limit=&cursor=`, clamp to `[1, ORDERS_PAGE_MAX]`, keyset order `createdAt desc, id desc`.
- `apps/payment-service/src/features/payments/fake-complete/*` + `payments.module.ts`
  — `POST /api/v1/payments/fake-complete` (404 when `PAYMENT_FAKE_MODE` off; publishes
  `PaymentCompletedEvent` when on).

**Verification (2026-06-26):** `pnpm --filter @food-delivery/{order,payment}-service lint`
clean. Non-destructive runtime smoke through the gateway with a self-signed HS256
dev token (ADR 0001), test rows cleaned up afterwards:

```bash
# dev token (one per VU): HS256 over {sub, roles:['customer']} with JWT_SECRET.
# Smoke used a throwaway node signer; the real one lands in loadtest/lib/auth.js (Phase 3).
TOKEN=$(node mint-token.js lt-cust-90001)
curl "$GW/api/v1/orders?limit=5" -H "authorization: Bearer $TOKEN"   # 200 []
# COD: add item -> checkout -> poll /orders                          => COOKING (<1s lag)
# fake-complete gated OFF                                            => 404 (fail-closed)
PAYMENT_FAKE_MODE=true docker compose up -d payment-service          # flip ON
# VNPAY: checkout -> PENDING -> POST /payments/fake-complete         => order PENDING->COOKING
docker compose up -d payment-service                                 # restore OFF (safe default)
```

Result: all four queues drained, async lag sub-second with the tuned knobs. The
running stack now reflects the Phase 0 tuned defaults on every service.

### Phase 1 — Observability stack

`docker-compose.observability.yml` overlay adds Prometheus, Grafana, cAdvisor,
node-exporter, postgres-exporter (x4), redis-exporter; enable the RabbitMQ
prometheus plugin. Add `prom-client` RED `/metrics` to each NestJS service.
Provision the Grafana datasource + dashboards (one System Overview + one
per-service). Verify: every target is `up` in Prometheus and panels render.

### Phase 2 — Seed (~1000 rows/DB, tied to VU identities)

Extend `apps/restaurant-service/prisma/seed.js` to ~150 restaurants / ~1000 menu
items. Add seed scripts for order_db, chat_db, user_profile_db that create
~1000 rows each, with `customerId = lt-cust-00001..00500` and mixed order
statuses, plus matching profiles + snapshots + chat. One `pnpm db:seed:all`.
Verify: row counts ~1000/DB and a sample VU id has order history.

### Phase 3 — k6 harness

`loadtest/`: dev-token signing helper (`sub = lt-cust-${__VU padded}`), the
scenario library (below), staged + breakpoint options, thresholds, custom
`async_lag` trend metric, Prometheus remote-write output. Verify: 1-VU run is
green end to end; tokens accepted by the gateway.

### Phase 4 — Run

Baseline staged run (100/200/500, 4-min holds) + breakpoint run, with the
observability stack recording. Then, per chosen experiments, flip one knob and
re-run for a before/after. Verify: clean plateaus visible in Grafana per level.

### Phase 5 — Analysis & report

Per level: p90/95/99 per endpoint, RPS, error rate, CPU/Mem per service, DB +
queue health, async lag. Identify the bottleneck service/endpoint/resource, name
the cause (knob/resource), and show the before/after for any knob flipped.

## Test scenarios

1. **Browse-read (public)** — list restaurants + view a random menu. Stresses
   restaurant-service reads + Postgres. No token.
2. **Customer journey (main)** — token -> browse -> add N items -> checkout ->
   poll order -> fake-complete payment -> view orders. Exercises all four queues.
3. **Checkout / async-pipeline stress** — higher checkout ratio to flood
   `cart_checkout_queue`; watch queue depth, consumer lag, outbox lag, async lag.
4. **Order-history read stress** — VUs with large seeded history hammer
   `GET /orders`; validates the pagination fix and DB read behaviour.
5. **Breakpoint** — continuous 0 -> 800+ to find the knee.
6. **Soak (optional)** — 100 VU for 30-60 min to catch memory/connection leaks.
7. **IdP micro-scenario** — Keycloak `/token` (ROPC) to characterise the IdP
   separately from business load.

Traffic mix per main-journey iteration: browse 100%, add-to-cart ~40%,
checkout ~15% (browse-heavy, realistic), with think-time `sleep` between steps.

## SLO thresholds (k6 pass/fail — starting points, tune after baseline)

- `http_req_failed` rate < 1%
- read endpoints (`/restaurants*`, `/orders`) p95 < 800ms
- write/checkout (`/cart*`, `/cart/checkout`) p95 < 1500ms
- `async_lag` (checkout -> order visible) p95 < 5s

## Repo layout

```
docker-compose.observability.yml      # overlay: prometheus, grafana, exporters
observability/
  prometheus/prometheus.yml           # scrape config (services + exporters + k6 RW)
  grafana/provisioning/{datasources,dashboards}/
loadtest/
  lib/auth.js                         # dev-token HS256 signing per VU
  lib/flow.js                         # shared journey steps
  scenarios/*.js                      # one file per scenario above
  run-staged.js  run-breakpoint.js
seed/                                 # cross-service ~1000-row seeders (+ db:seed:all)
```

## Out of scope

Host-run Vite frontends (3000-3003), real VNPay under load, distributed tracing,
CI integration, and production hardening of the dev-token / fake-payment bypasses
(tracked as security follow-ups in `docs/adr/0001` and `0002`).
