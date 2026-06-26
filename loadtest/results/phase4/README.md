# Phase 4 — Run results

Raw data + tooling for the Phase 4 load runs (2026-06-26). This is the
self-contained source for the Phase 5 `EVALUATION_REPORT.md`. SUT = the dockerized
backend behind api-gateway, with the Phase 0 tuned-knob defaults, Phase 2 seed
(~1000 rows/DB tied to `lt-cust-NNNNN`), and the Phase 1 observability overlay
recording.

Phase 5 has been completed. The final Vietnamese evaluation write-up is
`../../../EVALUATION_REPORT.md`; this directory remains the raw-data and tooling
source for reproducing its tables.

## Runs

| Run | When (host time) | Config | Result |
| --- | --- | --- | --- |
| Staged | 13:02:19–13:17:13 | `run-staged.js`, 100/200/500 × 4-min holds, `PAYMENT_MODE=mixed`, `PAYMENT_FAKE_MODE=true`, `K6_RW=1` | latency SLOs all pass; `http_req_failed` 15.7% (driven by the 500 level) |
| Breakpoint | 13:19:00–13:26:43 | `run-breakpoint.js`, 0→900 ramp, abort at >5% err | aborted at **435 VUs / 5.12%**; knee ~380–435 VUs |
| Knob ×3 | after | fixed-load isolated experiments | see `knobs-summary.md` |

## Headline findings

1. **Clean scaling to ~200 VUs, knee at ~380–435 VUs.** 100→200 doubles served RPS
   (160→320) at flat latency and 0% errors. The breakpoint knee (error >5%) is
   ~380 VUs / ~540 RPS; the SUT aborts at 435 VUs.
2. **Bottleneck = the single-process api-gateway (edge proxy).** At the knee the
   api-gateway is CPU-pegged (118–127% = one core maxed) while downstream services'
   server-side RED error rate stays 0% and Postgres is light. The client failures
   are **status-0 connection drops** (timeouts/refused), not 5xx — i.e. requests
   fail *at the edge*, before/at accept, not in the services or DB.
3. **The async machinery is NOT a bottleneck.** All business queues stay empty
   (ready peak 0) at every level and `async_lag` p95 holds ~520–560 ms from 100 to
   500 VUs and at the knee. The Phase 0 tuned async defaults (`PREFETCH=16`,
   `OUTBOX=500ms`) fully absorb the load.
4. **Knob before/afters confirm the Phase 0 choices** (`knobs-summary.md`):
   prefetch 16→1 blows async_lag median 35→567 ms (queue 0→18); outbox 500→2000
   slows read-model propagation 3.5–6×; connection_limit 20→5 raises GET /orders
   p95 +70%.

## Test-environment caveats (must appear in the report)

- **Load generator co-located with the SUT.** k6 runs in a container on the same
  16-core / 7.6 GiB WSL2 host. At 500 VUs k6 alone consumes ~7–12 cores
  (`unruffled_ptolemy`/`nice_colden` in the per-container tables are the throwaway
  k6 containers), starving the SUT of CPU. The status-0 edge failures and the
  ~380-VU knee are therefore partly an artifact of co-location; a dedicated
  load-gen host would push the knee higher. The *served-request* latencies and the
  *relative* knob before/afters are unaffected by this.
- **cAdvisor unusable on this host** (cgroup mapping): per-container CPU/mem come
  from `docker stats` (`sample.sh`), not cAdvisor.
- **RabbitMQ prometheus plugin is in aggregated mode** (no per-queue labels):
  per-queue depth comes from the management API (`sample.sh`).
- Memory was never the limit (≥2.8 GiB free throughout).

## Tooling (reproducible)

| File | Purpose |
| --- | --- |
| `sample.sh` | continuous sampler: `docker stats` + rabbitmq mgmt API → `samples-{stats,queues}.csv` |
| `collect.py` | Prometheus window collector (k6 client + RED + pg + host) → `*.json` |
| `agg.py` | aggregate the sampler CSVs over a window (per-container CPU/mem, per-queue depth) → `*.agg.json` |
| `summarize.py` | render the staged per-level JSON into `staged-summary.md` |
| `outbox_probe.py` | checkout→profile-snapshot lag micro-benchmark for the OUTBOX knob |

## Data files

- **Staged per level:** `staged-L{100,200,500}.json` (Prometheus) +
  `.agg.json` (sampler); rolled up in `staged-summary.md`;
  k6 whole-run summary in `staged-k6-summary.txt` (full log `staged.log`).
- **Breakpoint:** `bp-clean.*` (~303 VUs) and `bp-knee.*` (~408 VUs); log
  `breakpoint.log`.
- **Knobs:** `cs-tuned.*` / `cs-prefetch1.*` (prefetch), `outbox-500.json` /
  `outbox-2000.json` (outbox), `oh-tuned.json` / `oh-conn5.json` (DB pool);
  rolled up in `knobs-summary.md`.
- **Raw samples:** `samples-stats.csv`, `samples-queues.csv` (epoch-keyed; window
  any run by its `*.meta` start/end).

## Re-collect a window

```bash
# Prometheus metrics for a window:
python3 collect.py <start_epoch> <end_epoch> <label> out.json
# Sampler CPU/mem + queue depth for the same window:
python3 agg.py     <start_epoch> <end_epoch> <label> out.agg.json
```
