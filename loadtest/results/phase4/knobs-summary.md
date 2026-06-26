# Knob before/after experiments (Phase 4)

Each knob is exercised at a fixed load with the scenario that stresses the path it
gates, so the knob is the isolated independent variable. Tuned default = the value
in force on the running stack (Phase 0); naive = the flipped value. After each
experiment the knob is restored to the tuned default.

## 1. `RABBITMQ_PREFETCH` 16 → 1 — async drain throttle

Scenario: `checkout-stress` (COD), VUS=120, 100s. Gates the order-service
`cart_checkout_queue` consumer, so it moves `async_lag` (checkout → order visible
on GET /orders) and the queue depth.

| Metric | 16 (tuned) | 1 (naive) | Δ |
| --- | ---: | ---: | --- |
| async_lag median | 35 ms | 567 ms | **16× worse** |
| async_lag avg | 248 ms | 587 ms | 2.4× |
| async_lag p95 | 558 ms | 635 ms | +14% |
| cart_checkout_queue ready peak | 0 | 18 | backs up |
| checkouts/s | 73 | 61 | −16% |
| http_req_failed | 0% | 0% | — |

With `prefetch=1` the consumer holds one unacked message at a time, so the queue
backs up to 18 ready and the typical checkout waits a full queue-drain (median
35 → 567 ms). p95 moves less because the `async_lag` poll granularity is 500 ms
(the poller re-checks every 500 ms), which floors the tail at ~500 ms even when
tuned. The median is the clean signal.

## 2. `OUTBOX_POLL_INTERVAL_MS` 500 → 2000 — event publish latency

Probe: `outbox_probe.py`, 20 COD checkouts host-side. `async_lag` is NOT affected
by this knob (GET /orders reads order-service's own table, written synchronously
on consume). The outbox relay gates `order.created → user_profile` propagation, so
the probe times **relay_lag = (snapshot on GET /users/me/orders) − (order on GET
/orders)**.

| Metric | 500 ms (tuned) | 2000 ms (naive) | Δ |
| --- | ---: | ---: | --- |
| relay_lag median | 430 ms | 1506 ms | **3.5×** |
| relay_lag avg | 293 ms | 1577 ms | 5.4× |
| relay_lag p95 | 541 ms | 3253 ms | **6×** |
| total checkout→profile median | 473 ms | 1598 ms | 3.4× |
| total checkout→profile p95 | 586 ms | 3433 ms | 5.9× |

Lowering the poll from 2000 → 500 ms (the Phase 0 change) cuts read-model
propagation lag ~3.5× at the median and ~6× at p95. Confirms the knob's effect is
on cross-service read-model freshness, not on the synchronous order read.

## 3. `DB_CONNECTION_LIMIT` 20 → 5 — Prisma pool size (order-service)

Scenario: `order-history` (big-history customers, cursor paging), VUS=80, 90s.
Gates the order-service → order_db read pool.

| Metric | 20 (tuned) | 5 (naive) | Δ |
| --- | ---: | ---: | --- |
| GET /orders RED p95 (server) | 49 ms | 84 ms | **+70%** |
| GET /orders k6 p95 (client) | 52 ms | 68 ms | +31% |
| GET /orders k6 p90 | 44 ms | 57 ms | +30% |
| order_db connections peak | 22 (pool full) | 7 (capped at 5) | capped |
| RPS | 165 | 162 | flat |
| http_req_failed | 0% | 0% | — |

Capping the pool at 5 raises read latency a clear ~70% (RED p95 49 → 84 ms) and
caps DB concurrency, but the order-read is a light indexed keyset query, so it
neither breaches the 800 ms SLO nor errors at VUS=80 — and the api-gateway knee
(~380 VUs) prevents pushing order-history hard enough to make the 5-connection
pool the dominant cost. The more telling pool pressure is in the staged run:
**restaurant_db** (browse-heavy path) peaked at 22 ≈ cap 20 at 500 VUs, so the
connection_limit matters most for restaurant-service under browse load.

## Restore

All knobs were returned to the tuned defaults after the experiments
(`prefetch=16`, `outbox=500`, `connection_limit=20`) and `PAYMENT_FAKE_MODE=false`
(fake-complete → 404 fail-closed, verified).
