# EVALUATION_REPORT - Monitoring/Observability & Load Testing

Ngày thực hiện: 2026-06-26

Phạm vi báo cáo: đánh giá SUT, tức backend dockerized đi qua `api-gateway`, bằng
Prometheus + Grafana + k6. Số liệu gốc nằm trong `loadtest/results/phase4/`.

## 1. Hệ thống trước khi đánh giá (baseline)

SUT là backend chạy trong Docker Compose và được truy cập qua `api-gateway`.
Các frontend Vite chạy trên host (`system-tracking`, `customer-app`,
`restaurant-app`, `shipper-app`) và VNPay sandbox thật KHÔNG thuộc SUT của bài
đánh giá này.

Kiến trúc baseline, dùng lại sơ đồ trong `README.md`:

```mermaid
flowchart LR
  subgraph Browser["Host-run Vite apps - ngoài SUT"]
    System["system-tracking\n:3000"]
    Customer["customer-app\n:3001"]
    RestaurantApp["restaurant-app\n:3002"]
    Shipper["shipper-app\n:3003"]
  end

  Gateway["api-gateway\nNestJS :5000\nCORS + JWT + proxy"]
  Keycloak["keycloak\nOIDC :8080"]
  VNPay["VNPay sandbox - ngoài SUT load"]

  Browser -->|HTTP API| Gateway
  Browser -->|OIDC login/register| Keycloak
  Gateway -->|JWKS validation| Keycloak
  VNPay -->|return / IPN| Gateway

  subgraph Services["Dockerized backend services - SUT"]
    RestaurantSvc["restaurant-service\n:5001"]
    CartSvc["cart-service\n:5002"]
    OrderSvc["order-service\n:5003"]
    PaymentSvc["payment-service\n:5004"]
    ChatSvc["chat-service\n:5005"]
    UserProfileSvc["user-profile-service\n:5006"]
  end

  Gateway --> RestaurantSvc
  Gateway --> CartSvc
  Gateway --> OrderSvc
  Gateway --> PaymentSvc
  Gateway --> ChatSvc
  Gateway --> UserProfileSvc

  subgraph Data["Stateful infrastructure"]
    RestaurantDb[("restaurant-db\nPostgreSQL :5431")]
    OrderDb[("order-db\nPostgreSQL :5532")]
    ChatDb[("chat-db\nPostgreSQL :5632")]
    UserProfileDb[("user-profile-db\nPostgreSQL :5732")]
    Redis[("cart-redis\nRedis :6380")]
    Rabbit[("message-broker\nRabbitMQ :5673\nUI :15673")]
  end

  RestaurantSvc --> RestaurantDb
  CartSvc --> Redis
  CartSvc -->|item lookup| RestaurantSvc
  OrderSvc --> OrderDb
  ChatSvc --> ChatDb
  UserProfileSvc --> UserProfileDb
  OrderSvc -->|create payment URL| PaymentSvc

  CartSvc -->|CartCheckoutEvent| Rabbit
  Rabbit -->|cart_checkout_queue| OrderSvc
  PaymentSvc -->|PaymentCompletedEvent| Rabbit
  Rabbit -->|payment_completed_queue| OrderSvc
  OrderSvc -->|DeliveryAssignedEvent / OrderClosedEvent via outbox| Rabbit
  Rabbit -->|chat_lifecycle_queue| ChatSvc
  OrderSvc -->|OrderCreatedEvent / OrderStatusChangedEvent via outbox| Rabbit
  Rabbit -->|user_profile_queue| UserProfileSvc
  RestaurantSvc -->|MenuItemUpdatedEvent via outbox| Rabbit
  Rabbit -->|menu_item_updated_queue| CartSvc
```

Baseline đã có các tuned defaults từ Phase 0:

| Knob | Giá trị baseline | Mục đích |
| --- | ---: | --- |
| `RABBITMQ_PREFETCH` | `16` | Cho consumer drain nhiều message hơn thay vì nghẽn từng message một |
| `OUTBOX_POLL_INTERVAL_MS` | `500` | Giảm độ trễ relay outbox sang read model/service khác |
| `DB_CONNECTION_LIMIT` | `20` | Chặn pool Prisma rõ ràng cho từng DB |
| `ORDERS_PAGE_DEFAULT` / `ORDERS_PAGE_MAX` | `20` / `100` | Bound `GET /orders`, tránh unbounded read |
| `PAYMENT_FAKE_MODE` | `false` | Payment bypass tắt theo mặc định, fail-closed |

Dataset baseline là seed Phase 2, gắn với VU identities:

| DB | Dữ liệu load-test |
| --- | --- |
| `restaurant_db` | 150 generated restaurants / 988 items, cộng demo seed được giữ nguyên |
| `order_db` | 1201 orders / 3039 items, mixed lifecycle statuses |
| `chat_db` | 1624 conversations / 4012 messages |
| `user_profile_db` | 500 profiles / 1201 order snapshots |

Hai bypass chỉ dùng cho load test:

| Bypass | ADR | Dùng để | Caveat bảo mật |
| --- | --- | --- | --- |
| Dev token HS256 | `docs/adr/0001-loadtest-auth-via-self-signed-dev-tokens.md` | k6 mint token `sub=lt-cust-NNNNN` để bỏ qua browser login/Keycloak ROPC | Ai có `JWT_SECRET` có thể giả mạo identity. Phải bỏ/disable trước non-local deployment |
| `PAYMENT_FAKE_MODE` | `docs/adr/0002-payment-fake-mode-for-load-testing.md` | Hoàn tất payment giả để chạy cả `payment_completed`, `chat_lifecycle`, `user_profile` queues | Đây là payment bypass. Mặc định OFF và chỉ bật trong run local |

Trong staged run chính, `PAYMENT_FAKE_MODE` được bật tạm thời để exercise nhánh
payment, rồi restore về OFF sau Phase 4.

## 2. Quy trình thực hiện Phase 1 -> Phase 5

| Phase | Việc đã làm | Công cụ | Verify đã pass |
| --- | --- | --- | --- |
| Phase 1 - Observability stack | Thêm overlay Prometheus/Grafana/exporters và `/metrics` RED cho 7 service | `docker-compose.observability.yml`, Prometheus, Grafana, node-exporter, postgres-exporter, redis-exporter, RabbitMQ plugin, `prom-client` | 17 Prometheus targets `up`; 7 service trả `/health` + `/metrics`; Grafana có 2 dashboard |
| Phase 2 - Seed | Tạo seed ~1000 rows/DB, deterministic, gắn với `lt-cust-00001..00500` | `packages/loadtest-seed`, per-service `seed-loadtest.js`, `pnpm db:seed:all` | Seed idempotent; counts khớp; `GET /orders?limit=5` và `/users/me` trả dữ liệu nhất quán |
| Phase 3 - k6 harness | Xây harness Dockerized k6, dev-token per VU, scenario library, SLO thresholds, `async_lag` metric | `loadtest/run.sh`, `grafana/k6`, `loadtest/scenarios/*`, Prometheus remote write | 1-VU checkout-stress 0% fail; 5-VU journey 0% fail; browse/order-history/idp/soak smoke green |
| Phase 4 - Run | Chạy staged 100/200/500, breakpoint, và 3 knob before/after | `run-staged.js`, `run-breakpoint.js`, `sample.sh`, `collect.py`, `agg.py`, `outbox_probe.py` | Per-level windows collected; breakpoint abort đúng >5%; knobs restore về tuned defaults |
| Phase 5 - Analysis | Tổng hợp dữ liệu Phase 4 thành báo cáo này | `loadtest/results/phase4/*.json`, `*.agg.json`, `staged-summary.md`, `knobs-summary.md`, Grafana dashboard exports | Báo cáo nêu baseline, quy trình, số liệu, bottleneck, caveat, và runbook tái lập |

Nguồn xuất/đối chiếu chính:

- Grafana dashboard exports: `observability/grafana/dashboards/system-overview.json`
  và `observability/grafana/dashboards/service-red.json`.
- Prometheus window exports: `loadtest/results/phase4/staged-L{100,200,500}.json`,
  `bp-clean.json`, `bp-knee.json`.
- External sampler exports: `loadtest/results/phase4/*.agg.json`,
  `samples-stats.csv`, `samples-queues.csv`.
- Rolled-up tables: `loadtest/results/phase4/staged-summary.md` và
  `loadtest/results/phase4/knobs-summary.md`.

Không có PNG screenshot riêng trong repo; dữ liệu Grafana/Prometheus được lưu
dạng dashboard JSON + Prometheus window JSON/CSV export.

## 3. Tổng hợp số liệu và đánh giá toàn hệ thống

SLO dùng cho k6:

| SLO | Ngưỡng | Kết quả |
| --- | ---: | --- |
| `http_req_failed` | `< 1%` | Pass ở 100/200 VU, fail ở 500 VU và whole staged run |
| Read endpoints p95 | `< 800ms` | Pass ở mọi level |
| Write/checkout p95 | `< 1500ms` | Pass ở mọi level |
| `async_lag` p95 | `< 5s` | Pass ở mọi level |

### 3.1 Staged run 100/200/500 VU

Config: tuned defaults, `PAYMENT_MODE=mixed`, `PAYMENT_FAKE_MODE=true`,
`K6_RW=1`, hold 4 phút mỗi plateau. Latency dưới đây là request có đủ timing
để tính percentile; status-0 connection drops được tính riêng trong error rate.

| Metric | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| Total RPS observed | 160.1 | 319.7 | 682.7 |
| Iterations/s | 47.1 | 93.3 | 212.5 |
| Error rate | 0.00% | 0.00% | 28.89% |
| `async_lag` p95 | 520 ms | 525 ms | 529 ms |
| `async_lag` p99 | 2343 ms | 2395 ms | 1983 ms |
| Orders appeared/s | 6.9 | 14.1 | 19.8 |
| Host CPU busy | 18.8% | 29.2% | 73.3% |
| Host memory available min | 3133 MiB | 3025 MiB | 2811 MiB |

Client-observed endpoint latency p90/p95/p99, ms:

| Endpoint | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `GET /restaurants` | 8.4 / 10.1 / 16.1 | 11.2 / 14.6 / 25.6 | 121.1 / 172.6 / 265.2 |
| `GET /restaurants/{id}/menus` | 6.3 / 7.7 / 12.0 | 8.7 / 11.4 / 20.7 | 114.7 / 165.7 / 258.2 |
| `DELETE /cart` | 4.3 / 5.2 / 8.2 | 5.3 / 7.2 / 15.6 | 104.7 / 155.5 / 249.7 |
| `POST /cart/items` | 10.6 / 12.2 / 16.7 | 12.6 / 15.6 / 27.1 | 169.4 / 211.2 / 304.8 |
| `POST /cart/checkout` | 11.5 / 13.1 / 18.8 | 12.7 / 15.1 / 26.3 | 135.3 / 171.8 / 274.1 |
| `GET /orders` | 8.0 / 9.6 / 14.2 | 11.1 / 13.7 / 25.0 | 92.6 / 153.9 / 247.0 |
| `POST /payments/fake-complete` | 10.4 / 11.9 / 19.7 | 11.5 / 14.7 / 36.8 | 117.4 / 163.1 / 250.9 |

Server-side RED latency p95/p99, ms:

| Service | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `api-gateway` | 9.8 / 21.5 | 19.8 / 24.7 | 50.3 / 94.9 |
| `restaurant-service` | 6.3 / 9.9 | 9.2 / 19.9 | 39.0 / 49.6 |
| `cart-service` | 9.3 / 15.0 | 9.9 / 21.9 | 24.9 / 46.7 |
| `order-service` | 7.2 / 9.8 | 9.9 / 22.4 | 24.0 / 31.9 |
| `payment-service` | 9.2 / 18.6 | 9.4 / 19.2 | 9.8 / 21.0 |
| `chat-service` | 4.8 / 5.0 | 4.8 / 5.0 | 8.9 / 9.8 |
| `user-profile-service` | 4.8 / 5.0 | 4.8 / 5.0 | 4.8 / 5.0 |

Per-container CPU peak, % của một core:

| Container | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `api-gateway` | 66.7 | 85.6 | 127.5 |
| `restaurant-service` | 99.1 | 133.4 | 455.1 |
| `cart-service` | 20.7 | 31.8 | 50.2 |
| `order-service` | 37.2 | 96.3 | 114.0 |
| `payment-service` | 17.1 | 17.4 | 19.0 |
| `chat-service` | 16.9 | 31.5 | 19.4 |
| `user-profile-service` | 23.8 | 58.5 | 54.9 |
| `order-db` | 12.3 | 50.8 | 88.3 |
| `restaurant-db` | 10.6 | 18.6 | 34.9 |
| `chat-db` | 6.3 | 4.7 | 7.9 |
| `user-profile-db` | 6.5 | 16.6 | 16.5 |
| `cart-redis` | 3.9 | 5.5 | 8.9 |
| `rabbitmq` | 377.6 | 336.7 | 303.3 |
| `k6 load-gen` | 77.6 | 77.9 | 1219.4 |

Per-container memory peak, MiB:

| Container | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `api-gateway` | 80.5 | 82.3 | 105.0 |
| `restaurant-service` | 106.5 | 108.7 | 112.7 |
| `cart-service` | 98.8 | 112.8 | 107.1 |
| `order-service` | 140.8 | 139.7 | 134.9 |
| `payment-service` | 68.2 | 89.7 | 91.0 |
| `chat-service` | 104.1 | 101.0 | 100.7 |
| `user-profile-service` | 126.4 | 127.1 | 123.2 |
| `order-db` | 62.0 | 88.0 | 100.8 |
| `restaurant-db` | 44.6 | 53.7 | 66.5 |
| `chat-db` | 29.2 | 26.6 | 27.4 |
| `user-profile-db` | 34.9 | 39.0 | 42.6 |
| `cart-redis` | 16.9 | 16.7 | 15.6 |
| `rabbitmq` | 223.0 | 217.0 | 208.9 |
| `k6 load-gen` | 272.1 | 339.9 | 513.9 |

Postgres signals:

| Signal | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `restaurant_db` connections peak | 9 | 15 | 22 |
| `order_db` connections peak | 8 | 15 | 14 |
| `chat_db` connections peak | 3 | 3 | 3 |
| `user_profile_db` connections peak | 6 | 6 | 6 |
| `restaurant_db` active peak | 2 | 2 | 3 |
| `order_db` active peak | 2 | 3 | 3 |
| `chat_db` active peak | 2 | 2 | 2 |
| `user_profile_db` active peak | 3 | 2 | 2 |
| `restaurant_db` locks peak | 1 | 2 | 3 |
| `order_db` locks peak | 28 | 27 | 25 |
| `chat_db` locks peak | 1 | 1 | 2 |
| `user_profile_db` locks peak | 11 | 1 | 1 |

RabbitMQ queue depth/consumer lag proxy, ready/unacked peak:

| Queue | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| `cart_checkout_queue` | 0 / 1 | 0 / 1 | 0 / 3 |
| `payment_completed_queue` | 0 / 0 | 0 / 1 | 0 / 0 |
| `user_profile_queue` | 0 / 2 | 0 / 2 | 0 / 2 |
| `chat_lifecycle_queue` | 0 / 0 | 0 / 0 | 0 / 0 |
| `menu_item_updated_queue` | 0 / 0 | 0 / 0 | 0 / 0 |

Nhận xét staged:

- 100 -> 200 VU scale tuyến tính: RPS gần nhân đôi, error 0%, latency gần như
  phẳng.
- 500 VU vẫn pass mọi latency SLO trên request đã được phục vụ, nhưng error rate
  28.89% ở level này làm whole run fail `http_req_failed`.
- Queue ready peak luôn 0, `async_lag` p95 quanh 520-529 ms. Async path không
  phải bottleneck.
- `restaurant_db` connections peak 22, xấp xỉ cap 20, là áp lực thứ cấp trên
  browse-heavy path.

### 3.2 Breakpoint run

Breakpoint ramp 0 -> 900 VU, abort khi error rate >5%.

| Window | VUs | RPS observed | Error rate | `async_lag` p95 | Host CPU | API RED error | API CPU peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean window | 303 | 436.6 | 0.00% | 541 ms | 41.9% | 0.00% | 83.4% |
| Knee window | 408 | 564.0 | 12.65% | 556 ms | 62.6% | 0.00% | 118.0% |

Run abort tại khoảng 435 VU / 5.12% error. Knee vận hành nằm khoảng
380-435 VU, tương ứng khoảng 540 RPS. Failures là status-0 connection drops,
không phải HTTP 5xx từ downstream.

### 3.3 Knob before/after

| Knob | Scenario/probe | Tuned | Naive | Tác động chính |
| --- | --- | ---: | ---: | --- |
| `RABBITMQ_PREFETCH` | `checkout-stress`, 120 VU, 100s | 16 | 1 | `async_lag` median 35 -> 567 ms, queue ready 0 -> 18, checkouts/s 73 -> 61 |
| `OUTBOX_POLL_INTERVAL_MS` | `outbox_probe.py`, 20 COD checkouts | 500 ms | 2000 ms | relay_lag median 430 -> 1506 ms, p95 541 -> 3253 ms |
| `DB_CONNECTION_LIMIT` | `order-history`, 80 VU, 90s | 20 | 5 | `GET /orders` RED p95 49 -> 84 ms, RPS gần như flat, 0% fail |

Các thí nghiệm này xác nhận Phase 0 tuned defaults đang đúng hướng:

- Prefetch thấp làm queue consumer drain chậm và tăng async lag điển hình.
- Outbox poll chậm làm read-model freshness xấu đi rõ rệt, dù `GET /orders`
  không bị ảnh hưởng vì đọc table local của order-service.
- Pool DB quá nhỏ tăng latency read; ở staged run, áp lực đáng chú ý hơn nằm ở
  `restaurant_db` vì traffic mix browse-heavy.

### 3.4 Bottleneck và kết luận

Bottleneck thực tế: `api-gateway` single-process ở edge.

Bằng chứng:

- Tại knee, `api-gateway` đạt 118-127% CPU, tức xấp xỉ một core bị pegged.
- Downstream RED error rate vẫn 0%; server-side p95 còn thấp
  (`api-gateway` p95 50 ms ở 500 VU, downstream services thấp hơn hoặc tương
  đương).
- Postgres active connections thấp, locks không cho thấy tranh chấp nghiêm trọng.
- RabbitMQ queues không backlog; `async_lag` p95 vẫn khoảng 0.5s.
- Client failures là status-0 connection drops, không phải 5xx. Request fail ở
  rìa/accept/proxy path trước khi downstream trả lỗi.

Verdict capacity:

- SUT an toàn và ổn định tới khoảng 200 VU trong môi trường đo hiện tại.
- Vùng 300-320 VU vẫn sạch trong breakpoint.
- Knee xuất hiện khoảng 380-435 VU. Không nên dùng con số này như capacity
  production tuyệt đối vì k6 chạy chung host.

Caveat môi trường:

- k6 chạy chung 16-core / 7.6 GiB WSL2 host với SUT. Ở 500 VU, k6 dùng khoảng
  7-12 cores, nên knee ~380 VU bị kéo xuống bởi co-location. Dedicated load-gen
  host sẽ đẩy knee cao hơn.
- cAdvisor không map được per-container cgroups trên host này; CPU/mem per
  container lấy từ `docker stats` qua `sample.sh`.
- RabbitMQ prometheus plugin không có per-queue labels trên host này; per-queue
  depth lấy từ RabbitMQ management API qua `sample.sh`.
- Memory không phải giới hạn; host vẫn còn ít nhất khoảng 2.8 GiB available.

Khuyến nghị ưu tiên:

1. Scale `api-gateway` trước: chạy nhiều replica hoặc bật Node cluster/PM2 cho
   gateway, và đặt một edge load balancer phía trước. Đây là chokepoint hiện tại.
2. Sau khi gateway không còn là nút thắt, chạy lại breakpoint bằng load generator
   riêng host để đo knee thật hơn.
3. Theo dõi `restaurant-service`/`restaurant_db` sau khi gateway được scale, vì
   browse-heavy load đã đẩy `restaurant_db` connections peak lên 22, xấp xỉ cap.
4. Giữ tuned async defaults hiện tại: `RABBITMQ_PREFETCH=16` và
   `OUTBOX_POLL_INTERVAL_MS=500`.
5. Horizontal scale `order-service x2` nên là thí nghiệm kế tiếp nhưng không phải
   fix đầu tiên cho bottleneck hiện tại. Chạy nó sau khi edge được scale để xem
   order consumer/read path có thành nút thắt mới không.
6. Nếu cần localize sâu hơn từng hop, thêm distributed tracing ở vòng sau; Phase
   này chưa cần tracing để kết luận chokepoint.

## 4. Hướng dẫn tái lập từng bước

Chạy từ repo root.

### 4.1 Chuẩn bị clean checkout

```bash
corepack enable
pnpm install
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build
docker compose ps
```

Verify observability:

```bash
curl -fsS http://localhost:9090/-/ready
curl -fsS -u admin:admin http://localhost:3004/api/health
curl -fsS http://localhost:9090/api/v1/targets?state=active
```

Seed dữ liệu load-test:

```bash
pnpm db:seed:all
```

### 4.2 Bật payment fake mode cho staged mixed run

```bash
PAYMENT_FAKE_MODE=true docker compose \
  -f docker-compose.yml \
  -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate payment-service
```

### 4.3 Chạy sampler ngoài Prometheus

Sampler ghi `docker stats` và queue depth vào CSV. Để tái tạo đúng các bảng hiện
tại, để output trong `loadtest/results/phase4/`; scripts sẽ window theo epoch nên
CSV append vẫn dùng được.

```bash
SAMPLE_INTERVAL=8 ./loadtest/results/phase4/sample.sh loadtest/results/phase4 &
SAMPLER_PID=$!
```

### 4.4 Chạy staged run 100/200/500

```bash
STAGED_START=$(date +%s)
K6_RW=1 PAYMENT_MODE=mixed ./loadtest/run.sh run-staged.js \
  > loadtest/results/phase4/staged.log 2>&1
STAGED_END=$(date +%s)
printf '%s %s\n' "$STAGED_START" "$STAGED_END" > loadtest/results/phase4/staged.meta
```

Với defaults `RAMP=30s`, `HOLD=4m`, có thể collect stable windows như sau:

```bash
cd loadtest/results/phase4
python3 collect.py $((STAGED_START+45))  $((STAGED_START+240)) staged-L100 staged-L100.json
python3 agg.py     $((STAGED_START+45))  $((STAGED_START+240)) staged-L100 staged-L100.agg.json
python3 collect.py $((STAGED_START+315)) $((STAGED_START+510)) staged-L200 staged-L200.json
python3 agg.py     $((STAGED_START+315)) $((STAGED_START+510)) staged-L200 staged-L200.agg.json
python3 collect.py $((STAGED_START+585)) $((STAGED_START+780)) staged-L500 staged-L500.json
python3 agg.py     $((STAGED_START+585)) $((STAGED_START+780)) staged-L500 staged-L500.agg.json
python3 summarize.py > staged-summary.md
cd -
```

Nếu đổi `RAMP`/`HOLD`, chọn lại windows ở phần plateau ổn định và kiểm tra
`vus_max` trong từng JSON phải lần lượt là 100/200/500.

### 4.5 Chạy breakpoint

```bash
BP_START=$(date +%s)
K6_RW=1 PAYMENT_MODE=mixed ./loadtest/run.sh run-breakpoint.js \
  > loadtest/results/phase4/breakpoint.log 2>&1
BP_END=$(date +%s)
printf '%s %s\n' "$BP_START" "$BP_END" > loadtest/results/phase4/breakpoint.meta
```

Với defaults `TARGET=900`, `RAMP=15m`, hai windows dưới đây xấp xỉ vùng sạch
~300 VU và vùng knee ~400 VU. Sau khi collect, kiểm tra `vus_max` trong JSON; nếu
đổi `TARGET`/`RAMP`, chọn lại windows tương ứng trong Grafana.

```bash
cd loadtest/results/phase4
python3 collect.py $((BP_START+285)) $((BP_START+335)) bp-clean bp-clean.json
python3 agg.py     $((BP_START+285)) $((BP_START+335)) bp-clean bp-clean.agg.json
python3 collect.py $((BP_START+390)) $((BP_START+450)) bp-knee bp-knee.json
python3 agg.py     $((BP_START+390)) $((BP_START+450)) bp-knee bp-knee.agg.json
cd -
```

### 4.6 Chạy knob before/after

Prefetch:

```bash
VUS=120 DURATION=100s ./loadtest/run.sh scenarios/checkout-stress.js \
  > loadtest/results/phase4/cs-tuned.log 2>&1

RABBITMQ_PREFETCH=1 docker compose \
  -f docker-compose.yml \
  -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service chat-service user-profile-service cart-service

VUS=120 DURATION=100s ./loadtest/run.sh scenarios/checkout-stress.js \
  > loadtest/results/phase4/cs-prefetch1.log 2>&1

docker compose -f docker-compose.yml -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service chat-service user-profile-service cart-service
```

Outbox poll:

```bash
python3 loadtest/results/phase4/outbox_probe.py outbox-500 20 \
  loadtest/results/phase4/outbox-500.json

OUTBOX_POLL_INTERVAL_MS=2000 docker compose \
  -f docker-compose.yml \
  -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service restaurant-service

python3 loadtest/results/phase4/outbox_probe.py outbox-2000 20 \
  loadtest/results/phase4/outbox-2000.json

docker compose -f docker-compose.yml -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service restaurant-service
```

DB pool:

```bash
VUS=80 DURATION=90s ./loadtest/run.sh scenarios/order-history.js \
  > loadtest/results/phase4/oh-tuned.log 2>&1

DB_CONNECTION_LIMIT=5 docker compose \
  -f docker-compose.yml \
  -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service

VUS=80 DURATION=90s ./loadtest/run.sh scenarios/order-history.js \
  > loadtest/results/phase4/oh-conn5.log 2>&1

docker compose -f docker-compose.yml -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate order-service
```

Sau khi chạy xong, render/ghi lại bảng knob trong
`loadtest/results/phase4/knobs-summary.md`.

### 4.7 Restore an toàn

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml \
  up -d --no-deps --force-recreate payment-service order-service restaurant-service \
  chat-service user-profile-service cart-service

kill "$SAMPLER_PID"
```

Kiểm tra lại:

```bash
curl -fsS http://localhost:5000/health
curl -fsS http://localhost:9090/-/ready
```

Expected restored defaults: `RABBITMQ_PREFETCH=16`, `OUTBOX_POLL_INTERVAL_MS=500`,
`DB_CONNECTION_LIMIT=20`, `PAYMENT_FAKE_MODE=false`.
