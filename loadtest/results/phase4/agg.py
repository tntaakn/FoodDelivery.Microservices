#!/usr/bin/env python3
"""Aggregate the sample.sh CSVs over a [start,end] epoch window.

Per-container CPU%/mem peaks+means come from samples-stats.csv (docker stats),
per-queue depth peaks from samples-queues.csv (rabbitmq mgmt API) — the two
signals Prometheus can't serve on this WSL2 host.

Usage:  agg.py <start_epoch> <end_epoch> [label] [out.json]
"""
import csv, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def load(path):
    with open(path) as f:
        return list(csv.DictReader(f))


def fnum(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def main():
    start, end = int(sys.argv[1]), int(sys.argv[2])
    label = sys.argv[3] if len(sys.argv) > 3 else f"{start}-{end}"
    out_path = sys.argv[4] if len(sys.argv) > 4 else None

    stats = {}
    for r in load(os.path.join(HERE, "samples-stats.csv")):
        ts = int(r["epoch"])
        if not (start <= ts <= end):
            continue
        c = r["container"]
        cpu, mem = fnum(r["cpu_pct"]), fnum(r["mem_mib"])
        d = stats.setdefault(c, {"cpu": [], "mem": []})
        if cpu is not None:
            d["cpu"].append(cpu)
        if mem is not None:
            d["mem"].append(mem)

    containers = {}
    for c, d in sorted(stats.items()):
        if not d["cpu"]:
            continue
        containers[c] = {
            "cpu_peak": round(max(d["cpu"]), 1),
            "cpu_avg": round(sum(d["cpu"]) / len(d["cpu"]), 1),
            "mem_peak_mib": round(max(d["mem"]), 1) if d["mem"] else None,
            "samples": len(d["cpu"]),
        }

    queues = {}
    for r in load(os.path.join(HERE, "samples-queues.csv")):
        ts = int(r["epoch"])
        if not (start <= ts <= end):
            continue
        qn = r["queue"]
        ready, unack = fnum(r["ready"]), fnum(r["unacked"])
        d = queues.setdefault(qn, {"ready": [], "unack": []})
        if ready is not None:
            d["ready"].append(ready)
        if unack is not None:
            d["unack"].append(unack)
    qsum = {}
    for qn, d in sorted(queues.items()):
        if not d["ready"]:
            continue
        qsum[qn] = {
            "ready_peak": int(max(d["ready"])),
            "ready_avg": round(sum(d["ready"]) / len(d["ready"]), 1),
            "unack_peak": int(max(d["unack"])) if d["unack"] else None,
        }

    res = {"label": label, "start": start, "end": end,
           "containers": containers, "queues": qsum}
    if out_path:
        with open(out_path, "w") as f:
            json.dump(res, f, indent=2)

    print(f"== {label} sampler agg ({start}..{end}) ==")
    print(f"  {'container':32s} {'cpu_peak':>9s} {'cpu_avg':>8s} {'mem_peak_MiB':>13s}")
    for c, d in sorted(containers.items(), key=lambda kv: -kv[1]["cpu_peak"]):
        print(f"  {c:32s} {d['cpu_peak']:>8.1f}% {d['cpu_avg']:>7.1f}% {d['mem_peak_mib']:>13.1f}")
    print("  queue ready_peak / unack_peak:")
    for qn, d in qsum.items():
        if d["ready_peak"] or (d["unack_peak"] or 0):
            print(f"    {qn:34s} ready={d['ready_peak']} unack={d['unack_peak']}")
    busy = [q for q, d in qsum.items() if not d["ready_peak"] and not (d["unack_peak"] or 0)]
    if busy:
        print(f"    (idle, ready=unack=0: {', '.join(busy)})")
    if out_path:
        print(f"  -> {out_path}")


if __name__ == "__main__":
    main()
