#!/usr/bin/env python3
"""OUTBOX_POLL_INTERVAL_MS micro-benchmark.

async_lag (checkout -> order on GET /orders) is gated by the cart_checkout
consumer, NOT the outbox relay: GET /orders reads order-service's own table,
written synchronously when it consumes cart.checkout. The OUTBOX relay instead
gates order.created -> user_profile propagation, visible on GET /users/me/orders.
So this probe times BOTH:
  relay_lag = (snapshot visible on /users/me/orders) - (order visible on /orders)
which is the slice the OUTBOX_POLL_INTERVAL_MS knob actually moves.

Runs N COD checkouts host-side through the gateway with a self-signed dev token.

Usage:  outbox_probe.py <label> <N> [out.json]
"""
import base64, hashlib, hmac, json, statistics, sys, time, urllib.request, urllib.parse

GW = "http://localhost:5000"
SECRET = "dev-only-secret-change-me-2026"
SUB = "lt-cust-00007"
ADDR = "123 Loadtest Street, District 1"


def b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def token():
    now = int(time.time())
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    p = b64(json.dumps({"sub": SUB, "roles": ["customer"], "iat": now, "exp": now + 3600}).encode())
    sig = b64(hmac.new(SECRET.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{sig}"


def req(method, path, tok, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(GW + path, data=data, method=method)
    r.add_header("authorization", f"Bearer {tok}")
    if data:
        r.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        return e.code, None


def discover_item(tok):
    _, rs = req("GET", "/api/v1/restaurants", tok)
    for r in rs:
        rid = r["id"]
        _, menus = req("GET", f"/api/v1/restaurants/{rid}/menus", tok)
        for m in (menus or []):
            for it in m.get("items", []):
                if it.get("isAvailable", True):
                    return rid, it["id"]
    raise SystemExit("no available item found")


def main():
    label, N = sys.argv[1], int(sys.argv[2])
    out_path = sys.argv[3] if len(sys.argv) > 3 else None
    tok = token()
    rid, mid = discover_item(tok)

    relay, total = [], []
    ok = 0
    for i in range(N):
        req("DELETE", "/api/v1/cart", tok)
        st, _ = req("POST", "/api/v1/cart/items", tok,
                    {"restaurantId": rid, "menuItemId": mid, "quantity": 1})
        if st != 200:
            continue
        t0 = time.time()
        st, res = req("POST", "/api/v1/cart/checkout", tok,
                      {"deliveryAddress": ADDR, "paymentMethod": "COD"})
        if st != 202 or not res:
            continue
        cart_id = res.get("cartId")
        # poll /orders for the order
        order_id, t_order = None, None
        while time.time() - t0 < 15:
            _, arr = req("GET", "/api/v1/orders?limit=10", tok)
            found = next((o for o in (arr or []) if o.get("cartId") == cart_id), None)
            if found:
                order_id, t_order = found["id"], time.time()
                break
            time.sleep(0.1)
        if not order_id:
            continue
        # poll /users/me/orders for the snapshot
        t_profile = None
        while time.time() - t_order < 15:
            _, arr = req("GET", "/api/v1/users/me/orders?limit=10", tok)
            if any(o.get("orderId") == order_id for o in (arr or [])):
                t_profile = time.time()
                break
            time.sleep(0.1)
        if not t_profile:
            continue
        relay.append((t_profile - t_order) * 1000)
        total.append((t_profile - t0) * 1000)
        ok += 1
        time.sleep(0.4)

    def pct(xs, q):
        if not xs:
            return None
        xs = sorted(xs)
        return xs[min(len(xs) - 1, int(q * len(xs)))]

    res = {
        "label": label, "n": ok,
        "relay_lag_ms": {
            "median": round(statistics.median(relay), 1) if relay else None,
            "avg": round(statistics.mean(relay), 1) if relay else None,
            "p95": round(pct(relay, 0.95), 1) if relay else None,
            "max": round(max(relay), 1) if relay else None,
        },
        "total_lag_ms": {
            "median": round(statistics.median(total), 1) if total else None,
            "p95": round(pct(total, 0.95), 1) if total else None,
        },
    }
    if out_path:
        with open(out_path, "w") as f:
            json.dump(res, f, indent=2)
    print(f"== {label}  n={ok} ==")
    print(f"  relay_lag (order->profile snapshot): "
          f"median={res['relay_lag_ms']['median']}ms avg={res['relay_lag_ms']['avg']}ms "
          f"p95={res['relay_lag_ms']['p95']}ms max={res['relay_lag_ms']['max']}ms")
    print(f"  total_lag (checkout->profile): "
          f"median={res['total_lag_ms']['median']}ms p95={res['total_lag_ms']['p95']}ms")


if __name__ == "__main__":
    main()
