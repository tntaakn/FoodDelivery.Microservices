#!/usr/bin/env python3
"""Render the staged per-level JSON (collect.py) + agg JSON (agg.py) into markdown
tables for the evaluation report. Reads staged-L{100,200,500}.json[.agg].

Usage:  summarize.py > staged-summary.md
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = [100, 200, 500]
ENDPOINTS = ["GET /restaurants", "GET /restaurants/{id}/menus", "DELETE /cart",
             "POST /cart/items", "POST /cart/checkout", "GET /orders",
             "POST /payments/fake-complete", "GET /users/me"]
SVCS = ["api-gateway", "restaurant-service", "cart-service", "order-service",
        "payment-service", "chat-service", "user-profile-service"]
CTRS = ["api-gateway-container", "restaurant-service-container", "cart-service-container",
        "order-service-container", "payment-service-container", "chat-service-container",
        "user-profile-service-container", "order-db-container", "restaurant-db-container",
        "chat-db-container", "user-profile-db-container", "cart-redis-container",
        "rabbitmq-container", "unruffled_ptolemy"]


def load(p):
    with open(os.path.join(HERE, p)) as f:
        return json.load(f)


def g(d, *ks, default=None):
    for k in ks:
        if d is None:
            return default
        d = d.get(k) if isinstance(d, dict) else None
    return default if d is None else d


def f1(v):
    return "—" if v is None else f"{v:.1f}"


def f0(v):
    return "—" if v is None else f"{v:.0f}"


def pct(v):
    return "—" if v is None else f"{v*100:.2f}%"


def main():
    col = {lvl: load(f"staged-L{lvl}.json") for lvl in LEVELS}
    agg = {lvl: load(f"staged-L{lvl}.agg.json") for lvl in LEVELS}

    print("# Staged run — per-level summary (100 / 200 / 500 VUs)\n")
    print("Tuned-default config; mixed payment mode; `PAYMENT_FAKE_MODE=true`.\n")

    print("## Overview (k6 client-observed)\n")
    print("| Metric | 100 VU | 200 VU | 500 VU |")
    print("| --- | ---: | ---: | ---: |")
    rows = [
        ("VUs (max)", lambda d: f0(g(d, "k6", "vus_max"))),
        ("Total RPS (served)", lambda d: f1(g(d, "k6", "rps"))),
        ("Iterations/s", lambda d: f1(g(d, "k6", "iters_per_s"))),
        ("Error rate", lambda d: pct(g(d, "k6", "error_rate"))),
        ("async_lag p95 (ms)", lambda d: f0(g(d, "k6", "async_lag_p95_ms"))),
        ("async_lag max (ms)", lambda d: f0(g(d, "k6", "async_lag_max_ms"))),
        ("orders appeared/s", lambda d: f1(g(d, "k6", "orders_appeared_rate"))),
        ("orders timeout/s", lambda d: f1(g(d, "k6", "orders_timeout_rate"))),
        ("host CPU busy", lambda d: f"{g(d,'host','cpu_busy_pct')}%"),
        ("host mem avail min (MiB)", lambda d: f0(g(d, "host", "mem_avail_min_mib"))),
    ]
    for name, fn in rows:
        print(f"| {name} | {fn(col[100])} | {fn(col[200])} | {fn(col[500])} |")

    print("\n## Per-endpoint p95 latency (ms, k6 client) — served requests\n")
    print("| Endpoint | 100 VU | 200 VU | 500 VU |")
    print("| --- | ---: | ---: | ---: |")
    for ep in ENDPOINTS:
        vals = [g(col[lvl], "k6", "endpoints", ep, "p95_ms") for lvl in LEVELS]
        if all(v is None for v in vals):
            continue
        print(f"| {ep} | {f1(vals[0])} | {f1(vals[1])} | {f1(vals[2])} |")

    print("\n## Per-service RED p95 latency (ms, server-side)\n")
    print("| Service | 100 VU | 200 VU | 500 VU |")
    print("| --- | ---: | ---: | ---: |")
    for s in SVCS:
        vals = [g(col[lvl], "red", s, "p95_ms") for lvl in LEVELS]
        print(f"| {s} | {f1(vals[0])} | {f1(vals[1])} | {f1(vals[2])} |")

    print("\n## Per-container CPU peak (% of one core) — docker stats\n")
    print("| Container | 100 VU | 200 VU | 500 VU |")
    print("| --- | ---: | ---: | ---: |")
    for c in CTRS:
        label = c.replace("-container", "")
        if c == "unruffled_ptolemy":
            label = "k6 (load-gen)"
        vals = [g(agg[lvl], "containers", c, "cpu_peak") for lvl in LEVELS]
        print(f"| {label} | {f1(vals[0])} | {f1(vals[1])} | {f1(vals[2])} |")

    print("\n## Postgres connections (peak) + RabbitMQ queue depth (peak ready)\n")
    print("| Signal | 100 VU | 200 VU | 500 VU |")
    print("| --- | ---: | ---: | ---: |")
    for db in ["restaurant_db", "order_db", "chat_db", "user_profile_db"]:
        vals = [g(col[lvl], "pg", "conns_peak", db) for lvl in LEVELS]
        print(f"| pg conns peak — {db} | {f0(vals[0])} | {f0(vals[1])} | {f0(vals[2])} |")
    for q in ["cart_checkout_queue", "payment_completed_queue", "user_profile_queue",
              "chat_lifecycle_queue"]:
        vals = [g(agg[lvl], "queues", q, "ready_peak") for lvl in LEVELS]
        print(f"| rabbit ready peak — {q} | {f0(vals[0])} | {f0(vals[1])} | {f0(vals[2])} |")


if __name__ == "__main__":
    main()
