# Staged run — per-level summary (100 / 200 / 500 VUs)

Tuned-default config; mixed payment mode; `PAYMENT_FAKE_MODE=true`.

## Overview (k6 client-observed)

| Metric | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| VUs (max) | 100 | 200 | 500 |
| Total RPS (served) | 160.1 | 319.7 | 682.7 |
| Iterations/s | 47.1 | 93.3 | 212.5 |
| Error rate | 0.00% | 0.00% | 28.89% |
| async_lag p95 (ms) | 520 | 525 | 529 |
| async_lag max (ms) | 2456 | 2497 | 3642 |
| orders appeared/s | 6.9 | 14.1 | 19.8 |
| orders timeout/s | — | — | — |
| host CPU busy | 18.8% | 29.2% | 73.3% |
| host mem avail min (MiB) | 3133 | 3025 | 2811 |

## Per-endpoint p95 latency (ms, k6 client) — served requests

| Endpoint | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| GET /restaurants | 10.1 | 14.6 | 172.6 |
| GET /restaurants/{id}/menus | 7.7 | 11.4 | 165.7 |
| DELETE /cart | 5.2 | 7.2 | 155.5 |
| POST /cart/items | 12.2 | 15.6 | 211.2 |
| POST /cart/checkout | 13.1 | 15.1 | 171.8 |
| GET /orders | 9.6 | 13.7 | 153.9 |
| POST /payments/fake-complete | 11.9 | 14.7 | 163.1 |

## Per-service RED p95 latency (ms, server-side)

| Service | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| api-gateway | 9.8 | 19.8 | 50.3 |
| restaurant-service | 6.3 | 9.2 | 39.0 |
| cart-service | 9.3 | 9.9 | 24.9 |
| order-service | 7.2 | 9.9 | 24.0 |
| payment-service | 9.2 | 9.4 | 9.8 |
| chat-service | 4.8 | 4.8 | 8.9 |
| user-profile-service | 4.8 | 4.8 | 4.8 |

## Per-container CPU peak (% of one core) — docker stats

| Container | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| api-gateway | 66.7 | 85.6 | 127.5 |
| restaurant-service | 99.1 | 133.4 | 455.1 |
| cart-service | 20.7 | 31.8 | 50.2 |
| order-service | 37.2 | 96.3 | 114.0 |
| payment-service | 17.1 | 17.4 | 19.0 |
| chat-service | 16.9 | 31.5 | 19.4 |
| user-profile-service | 23.8 | 58.5 | 54.9 |
| order-db | 12.3 | 50.8 | 88.3 |
| restaurant-db | 10.6 | 18.6 | 34.9 |
| chat-db | 6.3 | 4.7 | 7.9 |
| user-profile-db | 6.5 | 16.6 | 16.5 |
| cart-redis | 3.9 | 5.5 | 8.9 |
| rabbitmq | 377.6 | 336.7 | 303.3 |
| k6 (load-gen) | 77.6 | 77.9 | 1219.4 |

## Postgres connections (peak) + RabbitMQ queue depth (peak ready)

| Signal | 100 VU | 200 VU | 500 VU |
| --- | ---: | ---: | ---: |
| pg conns peak — restaurant_db | 9 | 15 | 22 |
| pg conns peak — order_db | 8 | 15 | 14 |
| pg conns peak — chat_db | 3 | 3 | 3 |
| pg conns peak — user_profile_db | 6 | 6 | 6 |
| rabbit ready peak — cart_checkout_queue | 0 | 0 | 0 |
| rabbit ready peak — payment_completed_queue | 0 | 0 | 0 |
| rabbit ready peak — user_profile_queue | 0 | 0 | 0 |
| rabbit ready peak — chat_lifecycle_queue | 0 | 0 | 0 |
