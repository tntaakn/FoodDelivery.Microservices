#!/usr/bin/env bash
# Phase 4 external sampler. Captures the two signals the Prometheus stack can't
# serve on this WSL2 host:
#   - per-container CPU%/mem via `docker stats` (cAdvisor can't map per-container
#     cgroups on WSL2 — only systemd-slice ids appear), and
#   - per-queue depth/consumers via the RabbitMQ management API (the
#     rabbitmq_prometheus plugin here is in aggregated mode, no per-queue labels).
# Appends timestamped CSV rows. Run in the background during each k6 run.
#
#   ./sample.sh [out-dir]
set -uo pipefail
OUT="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
INT="${SAMPLE_INTERVAL:-8}"
STATS="$OUT/samples-stats.csv"
QUEUES="$OUT/samples-queues.csv"
[[ -f "$STATS" ]]  || echo "epoch,container,cpu_pct,mem_mib,mem_pct" > "$STATS"
[[ -f "$QUEUES" ]] || echo "epoch,queue,ready,unacked,consumers" > "$QUEUES"

while true; do
  TS=$(date +%s)
  docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}' 2>/dev/null \
    | while IFS='|' read -r name cpu mem memp; do
        cpu=${cpu%\%}; memp=${memp%\%}
        memmib=$(echo "$mem" | awk '{u=$1; if(u ~ /GiB/){sub(/GiB/,"",u);print u*1024} else {sub(/[MK]iB/,"",u);print u}}')
        echo "$TS,$name,$cpu,$memmib,$memp" >> "$STATS"
      done
  curl -fsS -u guest:guest 'http://localhost:15673/api/queues/%2F?columns=name,messages_ready,messages_unacknowledged,consumers' 2>/dev/null \
    | TS="$TS" python3 -c "
import sys,json,os
ts=os.environ['TS']
try:
  for q in json.load(sys.stdin):
    n=q['name']
    if n.endswith('.dlq') or '.retry.' in n: continue
    print(f\"{ts},{n},{q.get('messages_ready',0)},{q.get('messages_unacknowledged',0)},{q.get('consumers',0)}\")
except Exception: pass" >> "$QUEUES"
  sleep "$INT"
done
