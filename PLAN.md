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

### Phase 1 — Observability stack — ✅ DONE (2026-06-26)

Added the Tier-2 observability stack as a compose overlay, without changing the
base debug-friendly compose workflow. Run it with:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build
```

What shipped:

- `docker-compose.observability.yml` — Prometheus, Grafana, cAdvisor,
  node-exporter, postgres-exporter (x4), redis-exporter, and the RabbitMQ
  prometheus plugin overlay. RabbitMQ metrics are exposed on host `15692`; cAdvisor
  is scraped only inside the Docker network on `cadvisor:8080` (no host port, to
  avoid local `8081` conflicts).
- `observability/prometheus/prometheus.yml` — 5s scrape config for the 7 backend
  services, cAdvisor, node-exporter, the 4 Postgres exporters, redis-exporter,
  RabbitMQ, Grafana, and Prometheus itself. Prometheus remote-write receiver is
  enabled for k6 Phase 3 (`http://localhost:9090/api/v1/write`).
- `observability/grafana/provisioning/**` + `observability/grafana/dashboards/**`
  — provisioned Prometheus datasource and two dashboards: **FoodDelivery System
  Overview** and **FoodDelivery Service RED**.
- `observability/rabbitmq/enabled_plugins` — enables
  `[rabbitmq_management,rabbitmq_prometheus]` when the overlay is active.
- `packages/observability` — shared Prometheus helper package, loaded as JS at
  runtime with `.d.ts` types to match the repo's raw-workspace-package pattern.
- All 7 NestJS backend services (`api-gateway`, restaurant, cart, order, payment,
  chat, user-profile) now expose root `/metrics` with prom-client default
  process metrics plus HTTP RED:
  `http_requests_total{service,method,route,status_code}` and
  `http_request_duration_seconds_bucket{service,method,route,status_code}`.

Useful URLs:

- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3004` (`admin` / `admin`)
- RabbitMQ prometheus metrics: `http://localhost:15692/metrics`

Verification (2026-06-26):

```bash
pnpm install
for pkg in @food-delivery/api-gateway @food-delivery/restaurant-service \
  @food-delivery/cart-service @food-delivery/order-service \
  @food-delivery/payment-service @food-delivery/chat-service \
  @food-delivery/user-profile-service; do
  pnpm --filter "$pkg" lint || exit 1
done

docker compose -f docker-compose.yml -f docker-compose.observability.yml config
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build

for port in 5000 5001 5002 5003 5004 5005 5006; do
  curl -fsS "http://localhost:$port/health" >/dev/null
  curl -fsS "http://localhost:$port/metrics" | rg -m1 '^http_requests_total'
done

curl -fsS http://localhost:15692/metrics | rg -m1 '^# HELP rabbitmq_queue_messages_ready'
curl -fsS http://localhost:9090/-/ready
curl -fsS -u admin:admin 'http://localhost:3004/api/search?query=FoodDelivery'
curl -fsS http://localhost:9090/api/v1/targets?state=active
```

Result: all 17 Prometheus active targets were `up`: 7 backend services,
Prometheus, Grafana, cAdvisor, node-exporter, 4 Postgres exporters,
redis-exporter, and RabbitMQ. The two Grafana dashboards were provisioned and
discoverable through the Grafana API. Note: running Prisma lint for multiple
Prisma services in parallel can still clobber the shared generated
`@prisma/client`; use the sequential lint loop above for Phase 1 verification.

### Phase 2 — Seed (~1000 rows/DB, tied to VU identities) — ✅ DONE (2026-06-26)

Seeded ~1000 rows per database, tied to the VU identities
(`lt-cust-00001 .. lt-cust-00500`), so every VU starts with real order history and
the browse surface is large. Locked decisions (2026-06-26): per-service in-container
seeders + deterministic UUIDs; "Proposed" shape; "Mirror lifecycle" realism.

**Architecture.** The four databases are separate and are seeded by separate
per-service scripts (`apps/<svc>/prisma/seed-loadtest.js`) running INSIDE each
service container, so each uses its own generated `@prisma/client` and the
host-shared client is never clobbered (the documented host-Prisma fragility).
Cross-DB consistency — the same `orderId` / `customerId` / `restaurantId` /
`menuItemId` in every DB — is achieved purely by DETERMINISTIC generation in
`packages/loadtest-seed/src/dataset.js` (RFC-4122 UUIDv5 ids, seeded PRNG, a fixed
time anchor), so each seeder independently regenerates the identical dataset and a
re-run is idempotent. The generator lives under `packages/` only so the existing
`COPY packages ./packages` in every service Dockerfile bakes it into each image;
the seeders `require` it by relative path, adding no dependency edge.

**Deviation from the original line item (intentional):** the 150 generated
restaurants did NOT extend `restaurant-service/prisma/seed.js` (which runs on every
boot for the 4 demo restaurants). They went in a separate, opt-in
`seed-loadtest.js` so a normal `docker compose up` still shows only the 4 demo
restaurants; the whole load-test dataset is opt-in via `pnpm db:seed:all`. This
keeps boot behaviour unchanged (surgical) and parallels the 3 other services.

**What shipped (files):**

- `packages/loadtest-seed/{package.json,src/dataset.js}` — framework-free
  deterministic dataset generator (CommonJS, `node:crypto` only).
- `apps/restaurant-service/prisma/seed-loadtest.js` — 150 generated restaurants /
  ~990 menu items (names prefixed `[LT]`); demo restaurants untouched.
- `apps/order-service/prisma/seed-loadtest.js` — ~1200 orders + ~3000 order items,
  mixed statuses, shipper/handoff/timestamps mirroring the lifecycle.
- `apps/chat-service/prisma/seed-loadtest.js` — 2 conversations per assigned order
  (SHIPPER_CUSTOMER + SHIPPER_RESTAURANT), CLOSED for COMPLETED/CANCELLED + messages.
- `apps/user-profile-service/prisma/seed-loadtest.js` — 500 profiles + one snapshot
  per order, mirroring each order_db row exactly.
- `seed/seed-all.sh` + root `db:seed:all` script + `seed/README.md` — runs the 4
  seeders in dependency order via `docker compose exec`. Each seeder deletes only
  its own `lt-`-prefixed rows before re-inserting, so committed demo data is preserved.

**Seeded shape (generated rows; demo rows preserved on top):**

| DB | Rows | Detail |
| --- | --- | --- |
| restaurant_db | 150 restaurants / 988 items | + 4 demo / 16 items preserved → 154 / 1004 |
| order_db | 1201 orders / 3039 items | COMPLETED 596, CANCELLED 194, COOKING 147, DELIVERING 140, PENDING 124 |
| chat_db | 1624 conversations / 4012 messages | 812 assigned orders × 2 kinds; OPEN 432 / CLOSED 1196 |
| user_profile_db | 500 profiles / 1201 snapshots | one snapshot per order, mirrors order_db |

`lt-cust-00001..00020` carry a large history (21–50 orders each:
`00001`=35, `00005`=48) to exercise the `GET /orders` pagination fix.
Synthetic shipper roster `lt-ship-01..08`.

**Run (one-time rebuild bakes the seeders into the images, then seed):**

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build \
  restaurant-service order-service chat-service user-profile-service
pnpm db:seed:all
```

**Verification (2026-06-26):** generator self-check passed (deterministic; every
order references a catalog restaurant + items; every conversation references an
order; ids are valid UUIDv5). `pnpm db:seed:all` ran green against freshly built
images; re-running produced identical row counts (idempotent). DB counts matched
the table above. End-to-end through the gateway with an HS256 dev token
(`sub=lt-cust-00001`, ADR 0001):

```bash
curl "$GW/api/v1/orders?limit=5" -H "authorization: Bearer $TOKEN"          # 5 orders, paginated
curl "$GW/api/v1/orders?limit=5&cursor=<lastId>" -H "authorization: Bearer $TOKEN"  # next 5, distinct
curl "$GW/api/v1/users/me" -H "authorization: Bearer $TOKEN"                # profile + stats
```

`/users/me` stats for `lt-cust-00001` were internally consistent: total=35 =
completed 16 + cancelled 10 + active 9, confirming order_db ↔ user_profile_db
consistency and that the load-test read path is green.

### Phase 3 — k6 harness — ✅ DONE (2026-06-26)

Built the k6 harness in `loadtest/`: dev-token signing per VU, the full scenario
library, staged + breakpoint runners, SLO thresholds, the custom `async_lag`
trend metric, and optional Prometheus remote-write output.

**Runtime decision (locked with user):** k6 is NOT installed on the host.
Everything runs through `loadtest/run.sh`, which launches `grafana/k6` in a
throwaway container **on the compose network**, so scripts reach the SUT by
service DNS (`api-gateway:5000`, `prometheus:9090`, `keycloak:8080`) with nothing
installed on the host and no compose edit. Defaults target that mode; every URL
is overridable via env.

**IdP scenario decision (locked with user):** the realm has
`directAccessGrantsEnabled=false`, so ROPC (password grant) is disabled. Rather
than change the realm (a security-relevant edit needing `down -v`), the IdP
micro-scenario is a **no-login probe** — it measures IdP responsiveness via
discovery + JWKS (must 200) and the token endpoint (EXPECTED 4xx; we assert it
responds and time it). No realm change.

**What shipped (files):**

- `loadtest/run.sh` — Dockerized k6 runner. `K6_RW=1` adds
  `-o experimental-prometheus-rw`; forwards scenario knobs (`VUS`, `DURATION`,
  `PAYMENT_MODE`, `HOLD`, `RAMP`, `TARGET`, …) to the container.
- `loadtest/lib/config.js` — env-driven config (`__ENV`).
- `loadtest/lib/auth.js` — HS256 dev-token minting in k6 (`k6/crypto` HMAC +
  `k6/encoding` base64url), `sub = lt-cust-${VU padded}`, token cached per VU.
- `loadtest/lib/metrics.js` — custom metrics incl. `async_lag` (Trend, ms).
- `loadtest/lib/catalog.js` — `setup()` discovers a real, AVAILABLE browse
  catalog from the public restaurant API (so adds pass cart-service validation).
- `loadtest/lib/flow.js` — shared journey steps, each request tagged with a
  stable `name` so k6/Prometheus group per-endpoint and the SLO thresholds bind.
  `pollOrderByCartId` records `async_lag`. Includes `clearCart` (see fix below).
- `loadtest/lib/thresholds.js` — the SLO set.
- `loadtest/scenarios/{browse-read,customer-journey,checkout-stress,order-history,soak,idp-token}.js`
  — scenarios 1-4, 6, 7. Each is also runnable ad-hoc (constant-VU).
- `loadtest/run-staged.js` (Phase 4 staged 100/200/500, 4-min holds) and
  `loadtest/run-breakpoint.js` (scenario 5, ramp to the knee, aborts at >5% error
  rate). Both reuse the customer-journey iteration body + catalog setup.
- `loadtest/README.md` — runbook.

**Harness defect found + fixed during verify:** the customer journey leaves a
non-checked-out cart on ~60% of add iterations; the Cart enforces a
single-restaurant rule, so the NEXT iteration's add from a different restaurant
4xx'd — a self-inflicted ~1.5% error rate that would breach the `<1%` SLO and
confound results. Fixed by `clearCart()` at the start of each add (a fresh
shopping session, harmless 204 on an empty cart). `checkout-stress` was already
clean because it checks out every iteration.

**Verification (2026-06-26):** stack + observability overlay up and seeded.

```bash
# Full async pipeline at 1 VU (auth + add + checkout + async_lag):
VUS=1 DURATION=20s ./loadtest/run.sh scenarios/checkout-stress.js
#   => checks 100%, http_req_failed 0%, 15 checkouts → 15 orders appeared,
#      async_lag p95 512ms (SLO <5s).

# After the clearCart fix, the journey at 5 VUs:
VUS=5 DURATION=25s ./loadtest/run.sh scenarios/customer-journey.js
#   => checks 208/208, http_req_failed 0%, async_lag p95 982ms.

# Public + read + IdP + the default-reexport runner pattern:
VUS=3 DURATION=8s ./loadtest/run.sh scenarios/browse-read.js     # 100% / 0% fail
VUS=3 DURATION=8s ./loadtest/run.sh scenarios/order-history.js   # 100% / 0% fail (cursor paging)
VUS=2 DURATION=8s ./loadtest/run.sh scenarios/idp-token.js       # discovery/JWTS 200, token 4xx-responds
VUS=2 DURATION=8s ./loadtest/run.sh scenarios/soak.js            # journey reuse OK

# Heavy runners parse + resolve options/thresholds without spawning 500 VUs:
docker run --rm -v "$PWD/loadtest:/loadtest:ro" grafana/k6 inspect /loadtest/run-staged.js
docker run --rm -v "$PWD/loadtest:/loadtest:ro" grafana/k6 inspect /loadtest/run-breakpoint.js
```

All scenarios green; tokens accepted by the gateway via `verifyDevToken`; all SLO
thresholds passed at smoke scale.

### Phase 4 — Run — ✅ DONE (2026-06-26)

Ran the canonical staged + breakpoint loads with the observability stack
recording, plus three knob before/after experiments. All raw data + the
collection tooling live in `loadtest/results/phase4/` (see its `README.md`); that
directory is the self-contained source for the Phase 5 report.

**Decisions taken this phase (with user):** main staged run in `PAYMENT_MODE=mixed`
with `PAYMENT_FAKE_MODE=true` (drives `cart_checkout` + `payment_completed` +
`user_profile`; restored OFF after); 4-min holds (locked); soak skipped;
horizontal-scaling ×2 **not run** — documented as a Phase 5 recommendation instead.

**What was run:**

- **Staged** (`K6_RW=1 PAYMENT_MODE=mixed ./loadtest/run.sh run-staged.js`):
  100/200/500 VUs, 4-min holds, 14m40s. 101 003 iterations, 336 332 reqs. All
  latency SLOs **passed** (GET /restaurants p95 194ms, checkout p95 182ms,
  async_lag p95 547ms); only `http_req_failed` crossed (15.7%, entirely the 500
  level). Per-level metrics collected from Prometheus + the sampler →
  `staged-summary.md`.
- **Breakpoint** (`run-breakpoint.js`, 0→900, abort at >5% err): aborted at
  **435 VUs / 5.12%**; knee (err>5%) ~380 VUs / ~540 RPS. Clean to ~320 VUs.
- **Knobs** (fixed-load, isolated; tuned vs naive): `RABBITMQ_PREFETCH` 16→1
  (async_lag median 35→567 ms, cart_checkout_queue 0→18), `OUTBOX_POLL_INTERVAL_MS`
  500→2000 (read-model relay_lag median 430→1506 ms, p95 541→3253 ms),
  `DB_CONNECTION_LIMIT` 20→5 (GET /orders RED p95 49→84 ms). All restored after.

**Findings (full analysis is Phase 5):**

1. **Scales cleanly to ~200 VUs; knee ~380–435 VUs / ~540 RPS.** 100→200 doubles
   RPS (160→320) at flat latency, 0% errors.
2. **Bottleneck = the single-process api-gateway (edge proxy).** At the knee the
   gateway is CPU-pegged (~1 core, 118–127%) while downstream RED error stays 0%
   and Postgres is light; client failures are **status-0 connection drops**, not
   5xx — requests fail at the edge, not in the services/DB.
3. **The async stack is not a bottleneck.** Business queues stay empty (ready peak
   0) at every level; `async_lag` p95 ~520–560 ms from 100 VUs to the knee. The
   Phase 0 tuned async defaults hold.
4. **Secondary DB pressure:** `restaurant_db` pool peaked at 22 ≈ cap 20 under the
   browse-heavy 500-VU load (restaurant-service is the busiest downstream).

**Caveat (carried into the report):** the k6 load generator is co-located on the
same 16-core / 7.6 GiB WSL2 host and consumes ~7–12 cores at 500 VUs, so the
~380-VU knee is partly a co-location artifact; a dedicated load-gen host would push
it higher. Served-request latencies and the relative knob before/afters are
unaffected. cAdvisor (per-container) and the rabbitmq prometheus plugin (per-queue)
don't work on this host, so per-container CPU/mem came from `docker stats` and
per-queue depth from the rabbitmq management API (both in `sample.sh`).

**Verify:** all 3 latency-SLO families passed at 100/200; staged per-level windows
confirmed by `vus_max` = 100/200/500; knee reproduced by the breakpoint abort;
each knob shows a clear directional before/after; stack restored to tuned defaults
(`prefetch=16`, `outbox=500`, `connection_limit=20`, `PAYMENT_FAKE_MODE=false` →
fake-complete 404 fail-closed).

### Phase 5 — Analysis & report — ✅ DONE (2026-06-26)

Per level: p90/95/99 per endpoint, RPS, error rate, CPU/Mem per service, DB +
queue health, async lag. Identify the bottleneck service/endpoint/resource, name
the cause (knob/resource), and show the before/after for any knob flipped.

**Delivered:** `EVALUATION_REPORT.md` at the repo root, written in Vietnamese
after the Phase 4 data was complete. It is the single self-contained evaluation
write-up and covers, in order:

1. **Hệ thống trước khi đánh giá (baseline):** SUT topology, README architecture
   diagram, Phase 0 tuned defaults (`RABBITMQ_PREFETCH=16`,
   `OUTBOX_POLL_INTERVAL_MS=500`, `DB_CONNECTION_LIMIT=20`,
   `ORDERS_PAGE_DEFAULT/MAX=20/100`, `PAYMENT_FAKE_MODE=false`), Phase 2 seed
   shape, and the two test-only bypass ADRs with security caveats.
2. **Quy trình Phase 1 → Phase 5:** what was built/run in each phase, tools used,
   and verification that passed.
3. **Số liệu + đánh giá toàn hệ thống:** staged p90/p95/p99 endpoint latency, RPS,
   error rate, CPU/memory, Postgres connections/locks, RabbitMQ depth/unacked,
   async lag, breakpoint knee, knob before/afters, bottleneck conclusion, caveats,
   and remediation recommendations.
4. **Runbook tái lập:** copy-pasteable steps to bring up the stack, seed, run
   staged/breakpoint, collect Prometheus + sampler windows, flip knobs, and
   restore tuned defaults.

**Headline Phase 5 conclusion:** the real chokepoint is the single-process
`api-gateway` edge proxy. The SUT scales cleanly to ~200 VUs and stays clean to
~320 VUs in the breakpoint run; the knee is ~380–435 VUs / ~540 RPS on this
co-located WSL2 host. The async stack is healthy (`async_lag` p95 ~520–560 ms,
business queues ready peak 0). `restaurant_db` connection pressure is secondary.

**Recommendations recorded in the report:** scale `api-gateway` first, rerun with
a dedicated load-generator host, watch `restaurant-service`/`restaurant_db` after
the edge is fixed, keep the tuned async defaults, and run the deferred
`order-service x2` horizontal-scaling experiment after the gateway no longer masks
downstream limits.

**Verification:** report tables were populated from
`loadtest/results/phase4/staged-L*.json`, `*.agg.json`, `bp-*.json`,
`staged-summary.md`, and `knobs-summary.md`; the report also references the
Grafana dashboard exports under `observability/grafana/dashboards/`. No runtime
changes, staging, or commits were performed for Phase 5.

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
EVALUATION_REPORT.md                   # Phase 5 Vietnamese evaluation report
docker-compose.observability.yml      # overlay: prometheus, grafana, exporters
observability/
  prometheus/prometheus.yml           # scrape config (services + exporters + k6 RW)
  grafana/provisioning/{datasources,dashboards}/
  grafana/dashboards/                 # provisioned System Overview + Service RED
  rabbitmq/enabled_plugins            # management + prometheus plugins for overlay
packages/observability/               # shared NestJS prom-client RED metrics helper
packages/loadtest-seed/src/dataset.js # deterministic cross-DB seed generator (Phase 2)
apps/<svc>/prisma/seed-loadtest.js    # per-service in-container load-test seeders (Phase 2)
seed/
  seed-all.sh                         # runs the 4 seeders in-container (root: pnpm db:seed:all)
  README.md
loadtest/
  run.sh                              # Dockerized k6 runner (compose-network DNS)
  lib/config.js                       # env-driven config (__ENV)
  lib/auth.js                         # dev-token HS256 signing per VU
  lib/metrics.js                      # custom metrics incl. async_lag
  lib/catalog.js                      # setup() browse-catalog discovery
  lib/flow.js                         # shared journey steps (tagged per-endpoint)
  lib/thresholds.js                   # SLO pass/fail
  scenarios/*.js                      # browse-read, customer-journey, checkout-stress,
                                      #   order-history, soak, idp-token
  run-staged.js  run-breakpoint.js    # Phase 4 canonical staged + breakpoint runs
  results/phase4/                     # Phase 4 run data + collection tooling
    README.md                         #   index + headline findings + caveats
    sample.sh collect.py agg.py       #   sampler + Prometheus/sampler collectors
    summarize.py outbox_probe.py      #   per-level rollup + OUTBOX micro-benchmark
    staged-summary.md knobs-summary.md#   rolled-up result tables (Phase 5 source)
    *.json *.csv *.log *.meta         #   raw per-window metrics + samples + k6 logs
```

## Out of scope

Host-run Vite frontends (3000-3003), real VNPay under load, distributed tracing,
CI integration, and production hardening of the dev-token / fake-payment bypasses
(tracked as security follow-ups in `docs/adr/0001` and `0002`).
