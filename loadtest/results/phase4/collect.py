#!/usr/bin/env python3
"""Phase 4 Prometheus window collector.

Given a [start,end] epoch window, query Prometheus for the metrics the evaluation
report needs and emit a JSON blob (+ a short human summary). k6 client metrics
come from the remote-write series (k6_*), server-side RED from each service's
/metrics, Postgres from postgres-exporter, RabbitMQ aggregate from the plugin,
host from node-exporter. (Per-container CPU/mem and per-queue depth come from the
sibling sample.sh CSVs, not from here — see that script for why.)

Usage:  collect.py <start_epoch> <end_epoch> <label> [out.json]
"""
import json, sys, urllib.parse, urllib.request

PROM = "http://localhost:9090"
ENDPOINTS = [
    "GET /restaurants", "GET /restaurants/{id}/menus", "DELETE /cart",
    "POST /cart/items", "POST /cart/checkout", "GET /orders",
    "POST /payments/fake-complete", "GET /users/me",
]
DBS = "restaurant_db|order_db|chat_db|user_profile_db"


def q(expr, t):
    u = PROM + "/api/v1/query?" + urllib.parse.urlencode({"query": expr, "time": t})
    with urllib.request.urlopen(u, timeout=30) as r:
        return json.load(r)["data"]["result"]


def scalar(expr, t):
    r = q(expr, t)
    if not r:
        return None
    try:
        return float(r[0]["value"][1])
    except (ValueError, KeyError, IndexError):
        return None


def by_label(expr, t, key):
    out = {}
    for s in q(expr, t):
        name = s["metric"].get(key)
        if name is None:
            continue
        try:
            out[name] = float(s["value"][1])
        except (ValueError, KeyError, IndexError):
            pass
    return out


def main():
    start, end, label = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    out_path = sys.argv[4] if len(sys.argv) > 4 else None
    W = max(end - start, 15)
    t = end
    w = f"{W}s"

    res = {"label": label, "start": start, "end": end, "window_s": W}

    # ---- k6 client-observed ----
    res["k6"] = {
        "vus_max": scalar(f"max(max_over_time(k6_vus[{w}]))", t),
        "rps": scalar(f"sum(rate(k6_http_reqs_total[{w}]))", t),
        "error_rate": scalar(
            f"(sum(rate(k6_http_reqs_total{{expected_response='false'}}[{w}])) or vector(0)) "
            f"/ sum(rate(k6_http_reqs_total[{w}]))", t),
        "iters_per_s": scalar(f"sum(rate(k6_iterations_total[{w}]))", t),
        "async_lag_p95_ms": scalar(f"max(avg_over_time(k6_async_lag_p95[{w}])) * 1000", t),
        "async_lag_p99_ms": scalar(f"max(avg_over_time(k6_async_lag_p99[{w}])) * 1000", t),
        "async_lag_max_ms": scalar(f"max(max_over_time(k6_async_lag_max[{w}])) * 1000", t),
        "orders_appeared_rate": scalar(f"sum(rate(k6_orders_appeared_total[{w}]))", t),
        "orders_timeout_rate": scalar(f"sum(rate(k6_orders_not_visible_timeout_total[{w}]))", t),
        "payments_faked_rate": scalar(f"sum(rate(k6_payments_fake_completed_total[{w}]))", t),
    }
    eps = {}
    for name in ENDPOINTS:
        esc = name.replace("\\", "\\\\").replace('"', '\\"')
        sel = f'{{name="{esc}"}}'
        eps[name] = {
            "p90_ms": scalar(f"max(avg_over_time(k6_http_req_duration_p90{sel}[{w}])) * 1000", t),
            "p95_ms": scalar(f"max(avg_over_time(k6_http_req_duration_p95{sel}[{w}])) * 1000", t),
            "p99_ms": scalar(f"max(avg_over_time(k6_http_req_duration_p99{sel}[{w}])) * 1000", t),
            "p95_worst_ms": scalar(f"max(max_over_time(k6_http_req_duration_p95{sel}[{w}])) * 1000", t),
            "rps": scalar(f"sum(rate(k6_http_reqs_total{sel}[{w}]))", t),
        }
    res["k6"]["endpoints"] = eps

    # ---- server-side RED (per service) ----
    rate = by_label(f"sum by(service)(rate(http_requests_total[{w}]))", t, "service")
    err = by_label(
        f"(sum by(service)(rate(http_requests_total{{status_code=~'5..'}}[{w}])) or "
        f"(sum by(service)(rate(http_requests_total[{w}])) * 0)) "
        f"/ sum by(service)(rate(http_requests_total[{w}]))", t, "service")
    p95 = by_label(
        f"histogram_quantile(0.95, sum by(service,le)"
        f"(rate(http_request_duration_seconds_bucket[{w}]))) * 1000", t, "service")
    p99 = by_label(
        f"histogram_quantile(0.99, sum by(service,le)"
        f"(rate(http_request_duration_seconds_bucket[{w}]))) * 1000", t, "service")
    red = {}
    for svc in sorted(set(rate) | set(p95)):
        red[svc] = {
            "rps": rate.get(svc), "error_rate": err.get(svc),
            "p95_ms": p95.get(svc), "p99_ms": p99.get(svc),
        }
    res["red"] = red

    # ---- Postgres ----
    res["pg"] = {
        "conns_avg": by_label(
            f"sum by(datname)(avg_over_time(pg_stat_activity_count{{datname=~'{DBS}'}}[{w}]))",
            t, "datname"),
        "conns_peak": by_label(
            f"max_over_time((sum by(datname)(pg_stat_activity_count{{datname=~'{DBS}'}}))[{w}:10s])",
            t, "datname"),
        "active_peak": by_label(
            f"max_over_time((sum by(datname)(pg_stat_activity_count{{datname=~'{DBS}',state='active'}}))[{w}:10s])",
            t, "datname"),
    }
    locks = by_label(
        f"sum by(datname)(max_over_time(pg_locks_count{{datname=~'{DBS}'}}[{w}]))", t, "datname")
    if locks:
        res["pg"]["locks_peak"] = locks

    # ---- RabbitMQ aggregate (per-queue depth is in samples-queues.csv) ----
    res["rabbitmq"] = {
        "ready_peak": scalar(f"max_over_time(rabbitmq_queue_messages_ready[{w}])", t),
        "unacked_peak": scalar(f"max_over_time(rabbitmq_queue_messages_unacked[{w}])", t),
        "deliver_rate": scalar(f"rate(rabbitmq_global_messages_delivered_total[{w}])", t),
        "publish_rate": scalar(f"rate(rabbitmq_global_messages_received_total[{w}])", t),
    }

    # ---- Host (node-exporter) ----
    res["host"] = {
        "cpu_busy_pct": (lambda v: round(v * 100, 1) if v is not None else None)(
            scalar(f"1 - avg(rate(node_cpu_seconds_total{{mode='idle'}}[{w}]))", t)),
        "mem_avail_min_mib": (lambda v: round(v / 1048576, 1) if v is not None else None)(
            scalar(f"min_over_time(node_memory_MemAvailable_bytes[{w}])", t)),
        "load1_max": scalar(f"max_over_time(node_load1[{w}])", t),
    }

    out = json.dumps(res, indent=2)
    if out_path:
        with open(out_path, "w") as f:
            f.write(out)
    # human summary
    k = res["k6"]
    print(f"== {label}  (window {W}s) ==")
    print(f"  k6: VUs~{k['vus_max']}  RPS={fmt(k['rps'])}  err={pct(k['error_rate'])}  "
          f"async_lag p95={fmt(k['async_lag_p95_ms'])}ms max={fmt(k['async_lag_max_ms'])}ms")
    for name in ENDPOINTS:
        e = eps[name]
        if e["rps"]:
            print(f"    {name:34s} p95={fmt(e['p95_ms'])}ms p99={fmt(e['p99_ms'])}ms rps={fmt(e['rps'])}")
    print("  RED (p95 ms / err / rps):")
    for svc in sorted(red):
        r = red[svc]
        print(f"    {svc:22s} p95={fmt(r['p95_ms'])}  err={pct(r['error_rate'])}  rps={fmt(r['rps'])}")
    print(f"  pg conns peak: {res['pg']['conns_peak']}")
    print(f"  rabbitmq ready_peak={fmt(res['rabbitmq']['ready_peak'])} "
          f"unacked_peak={fmt(res['rabbitmq']['unacked_peak'])}")
    print(f"  host: cpu_busy={res['host']['cpu_busy_pct']}%  "
          f"mem_avail_min={res['host']['mem_avail_min_mib']}MiB  load1_max={fmt(res['host']['load1_max'])}")
    if out_path:
        print(f"  -> {out_path}")


def fmt(v):
    return "—" if v is None else (f"{v:.1f}" if isinstance(v, float) else str(v))


def pct(v):
    return "—" if v is None else f"{v*100:.2f}%"


if __name__ == "__main__":
    main()
