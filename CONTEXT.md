# CONTEXT - FoodDelivery.Microservices

Last updated: 2026-06-27

This is the single source of truth for project context. The old `NOTE.md` and
`description.md` files were merged here and removed. Do not recreate separate
context/runbook files unless the user explicitly asks for them.

## Working Agreement

- Do not auto-commit, auto-push, rewrite history, or run `git add` unless the
  user explicitly asks for that exact git operation.
- Treat `.env` files as local secrets. Commit only `.env.example`.
- Prefer surgical changes. Match the existing architecture and style.
- If a requirement is unclear, stop and ask before implementing.

## Current Project State

FoodDelivery.Microservices is a TypeScript monorepo for a food delivery platform
using microservices, DDD, CQRS, and Vertical Slice Architecture.

The backend is dockerized and runs through `docker compose`. The frontend apps
are not dockerized yet and run on the host with Vite.

`README.md` was synchronized on 2026-06-24 with the current service topology and
now includes a Mermaid architecture diagram. Keep README high-level; detailed
decisions, runbook notes, known gaps, and troubleshooting stay in this file.

| Area | Current decision |
| --- | --- |
| Runtime | Node.js >= 22 |
| Package manager | pnpm 10.33.2 via Corepack |
| Monorepo | Turborepo + pnpm workspaces |
| Backend framework | NestJS |
| Architecture | DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture |
| Database | PostgreSQL + Prisma for restaurant, order, chat, and user-profile services |
| Cache | Redis for cart service |
| Messaging | RabbitMQ via `@nestjs/microservices` + `amqplib` |
| Identity | Keycloak local OIDC (`food-delivery` realm) |
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 + Zustand |
| Local runtime | Docker Compose for backend, Vite dev servers for frontend apps |

Local machine note: Node was upgraded with nvm on 2026-06-23. `default` now
points to Node `v22.23.1`, and `~/.bashrc` runs `nvm use --silent default` after
loading nvm so new interactive shells use Node 22.

## Services And Ports

| Service | Host port | Status | Role |
| --- | ---: | --- | --- |
| `system-tracking` | 3000 | Built, host-run | Admin-only tracking app with Admin Dashboard and System Dashboard |
| `customer-app` | 3001 | Built, host-run | Customer frontend: browse restaurants, cart, checkout, orders |
| `restaurant-app` | 3002 | Built, host-run | Restaurant frontend: dashboard, menu, incoming orders |
| `shipper-app` | 3003 | Built, host-run | Shipper frontend: available and active deliveries |
| `api-gateway` | 5000 | Built, Dockerized | Browser-facing edge, CORS, JWT validation, proxy routing |
| `restaurant-service` | 5001 | Built, Dockerized | Restaurants, menus, menu items |
| `cart-service` | 5002 | Built, Dockerized | Redis-backed cart and checkout publisher |
| `order-service` | 5003 | Built, Dockerized | HTTP order API and RabbitMQ checkout consumer |
| `payment-service` | 5004 | Built, Dockerized | VNPay payment URL/IPN integration and payment event publisher |
| `chat-service` | 5005 | Built, Dockerized | Order-scoped chat between shipper/customer and shipper/restaurant |
| `user-profile-service` | 5006 | Built, Dockerized | Keycloak-backed app profiles, order history snapshots, and customer stats |
| `keycloak` | 8080 | Dockerized | Local OIDC identity provider, realm `food-delivery` |
| `restaurant-db` | 5431 -> 5432 | Dockerized | PostgreSQL database `restaurant_db` |
| `order-db` | 5532 -> 5432 | Dockerized | PostgreSQL database `order_db` |
| `chat-db` | 5632 -> 5432 | Dockerized | PostgreSQL database `chat_db` |
| `user-profile-db` | 5732 -> 5432 | Dockerized | PostgreSQL database `user_profile_db` |
| `cart-redis` | 6380 -> 6379 | Dockerized | Redis cart store |
| `message-broker` | 5673 -> 5672, 15673 -> 15672 | Dockerized | RabbitMQ AMQP and management UI |

Dev credentials:

- PostgreSQL: `food_delivery_user` / `SecurePassword123`
- RabbitMQ Management UI: `http://localhost:15673`, `guest` / `guest`
- Observability overlay:
  - Prometheus: `http://localhost:9090`
  - Grafana: `http://localhost:3004`, `admin` / `admin`
  - RabbitMQ prometheus metrics: `http://localhost:15692/metrics`
- Keycloak Admin Console: `http://localhost:8080`, master admin `admin` / `admin`
- Keycloak realm `food-delivery`, public client `food-delivery-web`
- Keycloak sample users:
  - `admin` / `admin123` -> role `admin`
  - `lan` / `customer123` -> role `customer`
  - `pho1979` / `restaurant123` -> role `restaurant` (owns **Pho 1979**)
  - `buncha` / `restaurant123` -> role `restaurant` (owns **Bun Cha Ha Noi**)
  - `comtam` / `restaurant123` -> role `restaurant` (owns **Com Tam Sai Gon**)
  - `pizzaforno` / `restaurant123` -> role `restaurant` (owns **Pizza Forno**)
  - `shipperhung` / `shipper123` -> role `shipper`
  - Each restaurant account carries a `restaurant_id` claim bound to its
    restaurant; the restaurant console is locked to that one restaurant (it
    only sees/manages its own orders + menu). To demo fulfilling an order, log
    in as the operator of the restaurant the customer ordered from.
- Compose gateway `JWT_SECRET`: `dev-only-secret-change-me-2026` (legacy env;
  frontend login does not use it)

## Local Runbook

Run commands from the repository root.

```bash
corepack enable
node -v   # should be v22.x
pnpm install
docker compose up -d --build
docker compose ps
```

The first Docker build can take a while because it installs workspace
dependencies and generates Prisma clients inside service images.

Check backend health:

```bash
curl http://localhost:5000/health
curl http://localhost:5001/health
curl http://localhost:5002/health
curl http://localhost:5003/health
curl http://localhost:5004/health
curl http://localhost:5005/health
curl http://localhost:5006/health
curl http://localhost:8080/realms/food-delivery/.well-known/openid-configuration
```

Run the Phase 1 observability overlay when working on monitoring/load testing:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build
curl http://localhost:9090/-/ready
curl -u admin:admin http://localhost:3004/api/health
curl http://localhost:9090/api/v1/targets?state=active
```

The overlay keeps the base compose debug ports unchanged. Prometheus is on host
`9090`, Grafana on host `3004`, and RabbitMQ prometheus metrics on host `15692`.
cAdvisor is intentionally scraped only inside Docker at `cadvisor:8080` (no host
port) to avoid local `8081` conflicts.

Run frontend apps on the host. Each command starts the same Vite codebase in a
different app flavor and port:

```bash
pnpm --filter @food-delivery/web dev:system      # http://localhost:3000
pnpm --filter @food-delivery/web dev:customer    # http://localhost:3001
pnpm --filter @food-delivery/web dev:restaurant  # http://localhost:3002
pnpm --filter @food-delivery/web dev:shipper     # http://localhost:3003
```

`pnpm --filter @food-delivery/web dev` is an alias for `dev:system`.

Frontend apps always call the local API gateway. Before using app workflows,
make sure the backend is running.

In Settings:

1. Keep Gateway URL as `http://localhost:5000`.

Real login/register uses Keycloak Authorization Code + PKCE. The frontend keeps
the Keycloak access token, refresh token, and id token in the local persisted
session and sends the access token to the gateway. After callback success it
best-effort calls `GET /api/v1/users/me` through the gateway so
`user-profile-service` can upsert the app profile from the current Keycloak
claims. A background timer refreshes the access token before it expires (which
also keeps the Keycloak SSO session from idling out), and protected calls also
refresh reactively before a request and on a 401. The stored id token is sent as
`id_token_hint` on login and logout so Keycloak logs out silently instead of
showing its confirmation page. The gateway CORS allow-list includes
`http://localhost:3000`, `:3001`, `:3002`, and `:3003`.

2026-06-24 Keycloak callback fix:

- Restaurant and shipper login were reported as hanging on
  `Đang hoàn tất đăng nhập ...`.
- Root frontend issue found: the callback's React StrictMode one-shot guard used
  a cleanup-local `cancelled` flag, so callback errors could be swallowed in dev
  and the page stayed on the loading state forever.
- `AuthCallbackPage` now keeps a separate mounted/active ref. StrictMode can
  still probe the effect, but Keycloak errors now render the error state instead
  of leaving the spinner.
- `exchangeCode` now aborts the Keycloak token request after 15 seconds and
  parses Keycloak JSON error messages into readable UI errors.
- Normal login now clears the browser's current Keycloak SSO session first:
  `startKeycloakAuth('login', ...)` stores the PKCE session, redirects through
  Keycloak's logout endpoint, returns to `/login?kc_continue=1`, then continues
  to the authorization endpoint with `prompt=login`. This prevents Keycloak from
  locking the restaurant/shipper login screen to a previously authenticated
  account and asking only for that account's password.
- The local Keycloak client was updated live on 2026-06-24 and the realm import
  now allows post-logout redirects to `/login*` on ports 3000-3003. Without that
  client setting, Keycloak rejects the logout hop with `Invalid redirect uri`.
- Live local Keycloak was checked on 2026-06-24: client
  `food-delivery-web` has redirect URIs and web origins for ports 3000-3003,
  `pho1979` has realm role `restaurant`, and `shipperhung` has realm role
  `shipper`.

2026-06-25 Keycloak login + session-refresh fix:

- Two reported issues fixed: (1) normal login forced a Keycloak
  "Do you want to log out?" page before a different account could sign in, and
  (2) an active user was auto-logged-out mid-session when the access token
  expired.
- Root cause of (1): the login flow routed through the Keycloak
  `end_session_endpoint` WITHOUT an `id_token_hint`. Keycloak shows the logout
  confirmation page whenever a browser SSO session exists and no hint is sent,
  even if the app itself thinks it is logged out. The app never stored the
  `id_token`, so it could never provide the hint.
- Fix for (1): `AuthUser` now carries `idToken` (persisted, and refreshed on
  every token refresh). The login-time logout hop and the in-app logout pass it
  as `id_token_hint`, so Keycloak logs out silently. In-app logout now always
  performs RP-initiated logout to clear the Keycloak SSO session, keeping SSO and
  the app session in sync, so the next login is clean even after an explicit
  logout.
- Root cause of (2): refresh was only reactive (before a request / on 401), and a
  single transient refresh error hard-cleared the session. With the live realm
  defaults (`accessTokenLifespan=300s`, `ssoSessionIdleTimeout=1800s`,
  `ssoSessionMaxLifespan=36000s`), an idle gap past the access-token lifespan, or
  any momentary refresh failure, logged the user out.
- Fix for (2): a background timer (`features/auth/useTokenAutoRefresh.ts`,
  mounted in `App`) refreshes ~30s before expiry and self-reschedules, which keeps
  resetting the SSO idle timer so the session lives to the 10h max while a tab is
  open. Store refresh is now single-flight (shared by the timer, the proactive
  pre-request check, and the 401 retry). Refresh clears the session ONLY on a
  definitive `invalid_grant`; transient errors (network/timeout/5xx/429) keep the
  session and retry. A logout/login during an in-flight refresh no longer
  resurrects the old session, and the 401 retry only re-sends when refresh
  produced a genuinely new token.
- Live local Keycloak checked on 2026-06-25: client `food-delivery-web` has
  `post.logout.redirect.uris` = `/login*` on ports 3000-3003 (so `${origin}/login`
  is an allowed post-logout redirect), `revokeRefreshToken` is `false` (refresh
  tokens are not rotated), and PKCE is `S256`.
- Files: `apps/web/src/lib/keycloak.ts`, `store/useStore.ts`,
  `services/realClient.ts`, `features/auth/LoginScreen.tsx`,
  `features/auth/useTokenAutoRefresh.ts`, `App.tsx`, `lib/types.ts`.
- Known limitations: the four apps run on separate ports, so a FIRST login on a
  second app (different `localStorage`) has no local `id_token` and may still show
  the logout confirmation page once; logging out of the first app (which now
  clears SSO) avoids it. Multi-tab token divergence is only possible if
  `revokeRefreshToken` is enabled (currently off).

Stop or reset:

```bash
docker compose down
docker compose down -v
```

`docker compose down -v` wipes local Postgres, Redis, RabbitMQ, and Keycloak
volumes. Use it if you need Keycloak to re-import a changed realm file.

### VNPay Sandbox / Ngrok

VNPay IPN is server-to-server, so VNPay cannot call `localhost`. For real
sandbox checkout, keep an HTTPS tunnel open to the gateway:

```bash
ngrok http 5000
PUBLIC_GATEWAY_URL=https://<your-ngrok-domain> docker compose up -d --build
```

The payment URL uses:

- `VNPAY_RETURN_URL=${PUBLIC_GATEWAY_URL}/api/v1/payments/vnpay/return`

Configure the VNPay Merchant Admin IPN URL separately:

- `${PUBLIC_GATEWAY_URL}/api/v1/payments/vnpay/ipn`

If ngrok is not running or VNPay still points to an old tunnel URL, payment can
succeed at VNPay but the order will remain `PENDING` because `payment.completed`
never reaches RabbitMQ/order-service. The current session used:
`https://wasabi-require-carnation.ngrok-free.dev`.

## Fresh Database Seed

`restaurant-service` now owns a committed Prisma seed script at
`apps/restaurant-service/prisma/seed.js`. Its Docker entrypoint runs:

```bash
pnpm exec prisma migrate deploy && node prisma/seed.js && node dist/main.js
```

The seed is idempotent through fixed UUIDs and currently creates four
restaurants with menus/items: `Pho 1979`, `Bun Cha Ha Noi`, `Com Tam Sai Gon`,
and `Pizza Forno`. All restaurant, menu, and menu item IDs are real UUIDs
because `cart-service` validates `restaurantId` and `menuItemId` with
`@IsUUID()` before adding items to cart.

2026-06-25 live local DB refresh:

- `apps/restaurant-service/prisma/seed.js` was updated from legacy
  `seed-restaurant-*` IDs to fixed UUIDs.
- The seed deletes the old committed legacy seed restaurants before upserting
  the UUID seed data; this prevents the customer app from listing restaurants
  that cannot pass cart validation.
- The local restaurant DB was refreshed through host `DATABASE_URL`, then
  `docker compose up -d --build restaurant-service` rebuilt/recreated the
  service so future entrypoint seed runs use the UUID script.
- The four committed seed restaurants/items are active and available through
  the gateway. The local restaurant DB also had one pre-existing live-created
  restaurant (`Pho Demo Live`); it was preserved.
- Redis cart cache had no existing user carts before the refresh. A smoke-test
  cart/order/profile created with `seed-test-customer` was removed after
  verification.

Run manually on the host only when `DATABASE_URL` points at the restaurant DB:

```bash
pnpm --filter @food-delivery/restaurant-service db:seed
```

Check seeded data through the gateway:

```bash
curl http://localhost:5000/api/v1/restaurants
curl http://localhost:5000/api/v1/restaurants/d1beac85-5329-47db-9029-ced5cb32d868/menus
```

## Connection Rules

Inside Docker, do not connect to backing services with `localhost`. Use Docker
service names and container ports:

- `restaurant-db:5432`
- `order-db:5432`
- `chat-db:5432`
- `user-profile-db:5432`
- `cart-redis:6379`
- `message-broker:5672`
- `keycloak:8080`
- `restaurant-service:5001`
- `cart-service:5002`
- `order-service:5003`
- `payment-service:5004`
- `chat-service:5005`
- `user-profile-service:5006`

When running an app on the host with `pnpm dev`, use host ports instead:

- `localhost:5431` for restaurant Postgres
- `localhost:5532` for order Postgres
- `localhost:5632` for chat Postgres
- `localhost:5732` for user-profile Postgres
- `localhost:6380` for Redis
- `localhost:5673` for RabbitMQ
- `localhost:8080` for Keycloak
- `localhost:5001`, `localhost:5002`, `localhost:5003` for services
- `localhost:5004` for payment-service
- `localhost:5005` for chat-service
- `localhost:5006` for user-profile-service

The committed `.env.example` files document local API settings. Compose injects
Docker-mode environment variables directly and does not rely on local `.env`
files.

## 2026-06-26 Reliability, Saga, Outbox, DDD & Ownership Pass

This pass closed the major reliability/architecture gaps the REPORT flagged. All
six backend services + the gateway lint clean (`pnpm lint`), and the web app
builds.

### New shared package: `@food-delivery/shared-messaging`

Framework-free, loaded as raw `.ts` at runtime like `shared-events` (so: no real
`enum`s, no constructor parameter properties, no third-party runtime imports).
It is the single source of truth BOTH the publisher/relay and the consumer agree
on:

- `rmqEnvelope(pattern, data)` — the exact `{ pattern, data }` wire shape a NestJS
  `@EventPattern` consumer expects, so the hand-rolled outbox relay and Nest RMQ
  consumers interoperate byte-for-byte.
- `OutboxMessageInput` — the row a service appends to its Outbox table.
- Dead-letter/retry topology: `dlqName(q)`, `retryQueueName(q, ttlMs)`,
  `RETRY_BACKOFFS_MS = [10s, 30s, 120s]`, `backoffMsForAttempt`,
  `MAX_DELIVERY_ATTEMPTS = 5`, `ATTEMPTS_HEADER = x-attempts`.

### 1. Transactional Outbox (order-service, restaurant-service)

- New `OutboxMessage` table + `OutboxStatus` enum in `order_db` and
  `restaurant_db` (migrations `20260626090000_*`).
- A business change and the integration event(s) it emits are written in ONE
  Prisma `$transaction` — no more best-effort publish after commit (the
  dual-write hazard). `order-service` writes `order.created` /
  `order.status.changed` / `delivery.assigned` / `order.closed`;
  `restaurant-service` writes `menu.item.updated`.
- An `OutboxRelay` background worker (interval poll, non-reentrant) drains PENDING
  rows, publishes each with PUBLISHER CONFIRMS, and only then marks it PUBLISHED.
  Publish failures back off (`availableAt`) up to `OUTBOX_MAX_ATTEMPTS` (default
  10), then park as `FAILED`. The `eventId` is stable across re-publishes, so a
  redelivery is deduped by the consumer (effectively-once).

### 2. Saga compensation — VNPay PENDING timeout

- `expire-pending-payments` slice in order-service: a worker
  (`ORDER_PAYMENT_SWEEP_INTERVAL_MS`, default 60s) cancels orders left `PENDING`
  longer than `ORDER_PAYMENT_TIMEOUT_MS` (default 600000 = 10 min) through the
  aggregate (`order.cancel()`), emitting `order.status.changed` (→ user-profile
  reverts snapshot) and `order.closed` (→ chat closes conversations) via the
  outbox. Concurrency-safe: a real `payment.completed` racing the sweep wins the
  optimistic-version CAS, so a paid order is never wrongly cancelled.
- `VNPAY_EXPIRE_MINUTES` lowered 15 → 10 so the VNPay payment URL expires when the
  cancel sweep fires (a late payment is rejected by VNPay rather than racing).

### 3. Message-broker reliability (all producers + consumers)

- **Publisher Confirms** everywhere via `RabbitGateway` (a per-service compiled
  wrapper over `amqp-connection-manager`'s confirm channel): the outbox relays,
  plus cart-service (`cart.checkout`) and payment-service (`payment.completed`)
  which were switched OFF Nest's non-confirm `ClientProxy`.
- **Dead-letter queues + delayed-retry**: every consumer routes failures through
  `consumeWithRetry`. Transient faults are re-published to a backoff
  `<queue>.retry.<ttl>ms` delay queue (which dead-letters back into the main
  queue after the TTL) up to `MAX_DELIVERY_ATTEMPTS`; poison messages and
  retry-exhausted messages are parked in `<queue>.dlq`. No more tight
  `nack(requeue=true)` loops, no more silent drops. This adds queues but does NOT
  change the existing main-queue arguments, so no broker reset is required for it.

### 4. Domain integrity & ownership

- The `Order` aggregate now OWNS `assignedShipperId/Name`,
  `restaurantHandoffConfirmedAt`, `shipperPickupConfirmedAt`, plus a `version`
  optimistic-lock column. New domain methods: `assignShipper`,
  `confirmRestaurantHandoff`, `confirmShipperPickup` (promotes to DELIVERING when
  both confirm), `cancel`. The old raw `updateMany`/`$transaction` paths in
  `assign-delivery` and `update-status` are gone; `repository.save` does a
  version-checked update (the loser of a race gets 409) + the outbox write.
- **Resource ownership** (`order-authorization.ts`, `chat-access.ts`): a
  `restaurant` user may act on an order/conversation only when its restaurant
  matches the trusted `x-restaurant-id`; a `shipper` only when it is the assigned
  shipper; admin overrides; customers stay owner-scoped. This replaces the coarse
  "any restaurant/shipper role" checks.
- Ownership source: Keycloak user attribute `restaurantId` → token claim
  `restaurant_id` (protocol mapper on client `food-delivery-web`) → gateway
  extracts it and injects the trusted `x-restaurant-id` header (stripping any
  client-sent copy). **Every restaurant now has its own operator account** mapped
  to its UUID: `pho1979`→`d1beac85…`, `buncha`→`355ecaf8…`, `comtam`→`83437107…`,
  `pizzaforno`→`dd29e2ba…`. (See the dedicated section below for the full set of
  ownership/VNPay/login fixes added on top of this pass.)
- **`MenuItemUpdatedEvent` wired**: restaurant-service emits it (transactionally)
  on price/availability change; cart-service is now a HYBRID app consuming
  `menu_item_updated_queue`. `Cart.applyMenuItemUpdate` drops a line that went
  unavailable or adopts the new authoritative price for every affected cart
  (found via a Redis `SCAN`; demo-scale, a per-item index would scale better).

### Required one-time reset

Because the Keycloak realm gained the `restaurant_id` mapper + the `pho1979`
attribute, and the Prisma schemas gained new migrations, apply with:

```bash
docker compose down -v && docker compose up -d --build
```

(Existing Keycloak volumes do NOT re-import a changed realm; the new DB
migrations are applied by each image's `prisma migrate deploy` on boot.)

### New env (docker-compose.yml)

- order-service: `OUTBOX_POLL_INTERVAL_MS`, `ORDER_PAYMENT_TIMEOUT_MS=600000`,
  `ORDER_PAYMENT_SWEEP_INTERVAL_MS=60000`.
- restaurant-service: `RABBITMQ_MENU_ITEM_UPDATED_QUEUE`,
  `RABBITMQ_PUBLISH_TIMEOUT_MS`, `OUTBOX_POLL_INTERVAL_MS`.
- cart-service: `RABBITMQ_MENU_ITEM_UPDATED_QUEUE`, `RABBITMQ_PREFETCH`.
- payment-service: `VNPAY_EXPIRE_MINUTES` now `10`; `CUSTOMER_APP_URL` now
  overridable (`${CUSTOMER_APP_URL:-http://localhost:3001}`) for deploys.

## 2026-06-26 follow-up: per-restaurant ownership, VNPay reconcile, login, queue contract

Bug-fix pass on top of the reliability pass above. Verified at runtime with REAL
Keycloak tokens (see REPORT.md appendix). Lint clean across all 8 workspaces; web
builds.

- **Per-restaurant operator accounts + UI lock.** The realm now seeds one
  `restaurant`-role account per seeded restaurant (`pho1979`, `buncha`, `comtam`,
  `pizzaforno`), each with a `restaurant_id` attribute. The frontend reads
  `restaurant_id` into `auth.restaurantId` (`lib/keycloak.ts`), and the restaurant
  console (`features/restaurant/*` + restaurant chat) is **bound to that one
  restaurant** — the cross-restaurant switcher/dropdown is gone (`useOwnRestaurant`
  replaces `useRestaurants`; the unused store `selectedRestaurantId` was removed).
- **Backend ownership enforcement.** `GET /orders/restaurant/:id` and the order
  status/cancel path require `x-restaurant-id` to match (admin overrides). New
  `restaurant-service` ownership (`assertOwnsRestaurant` + identity decorators)
  guards every menu write (create-menu, create-item, update-price,
  update-availability). This fixes the "restaurant clicks confirm → 403" bug,
  which was caused by the operator viewing another restaurant's orders.
- **Role-scoped chat visibility and access.** `chat-service` now gates
  conversation list/read/send by BOTH participant identity and conversation kind:
  customers can only use `SHIPPER_CUSTOMER`; restaurants can only use
  `SHIPPER_RESTAURANT` for their trusted `x-restaurant-id`; the assigned shipper
  can use both; admin keeps override access. `ChatPage` mirrors the same role
  split in the UI, so customer/restaurant message pages no longer show the
  other side's thread.
- **VNPay completes on return (deploy + localhost).** `vnpay-return.controller.ts`
  now verifies the signature and runs the same `HandleVnpayIpnCommand` (publish
  `payment.completed`, idempotent) before redirecting with `paymentStatus`. The
  IPN remains authoritative in production; the return path lets a paid order leave
  `PENDING` even on localhost (where VNPay's IPN can't reach the host). The order
  detail page reads `paymentStatus`, toasts the result, and shows a "Đã thanh
  toán" badge once a VNPAY order is no longer PENDING.
- **Login/session fixes.** The realm sets token lifespans (`accessTokenLifespan`
  900s, `ssoSessionIdleTimeout` 3600s, max 36000s) so idle/backgrounded tabs are
  not logged out prematurely. The login flow no longer forces a Keycloak
  logout-hop when there is no `id_token_hint` (which showed Keycloak's logout
  confirmation page — the "must log out before logging in again" bug); it relies
  on `prompt=login` instead.
- **Queue-name contract.** `@food-delivery/shared-messaging` now exports
  `QUEUE_NAMES` (the 5 business queues), `ALL_QUEUE_NAMES`, and `topologyFor()`.
  Every service takes its queue-name default from `QUEUE_NAMES` (env still
  overrides); DLQ/retry names are derived from it.

### Reset requirement (unchanged)

The realm changed again (3 new accounts + token lifespans), so a one-time
`docker compose down -v && docker compose up -d --build` is required for Keycloak
to re-import it. Seed restaurant UUIDs are fixed, so the `restaurant_id`
attributes stay valid across resets.

## 2026-06-27 Restaurant-confirmation step + board query limits (evaluation pass)

Triggered by the `evaluation` branch: mock data was seeded into the platform
databases for measurement, which exposed two problems — board queries returned
unbounded result sets (the shipper "Đơn khả dụng" board showed 32,000+ orders and
stalled the DB), and an order skipped restaurant acceptance. All 8 workspaces lint
clean (`pnpm lint`) and the web app builds. Microservice boundaries unchanged.

### 1. New lifecycle state: `CONFIRMING` (chờ nhà hàng xác nhận)

A paid/placed order no longer jumps straight to `COOKING`. A new state sits
between payment/placement and preparation:

- Status flow is now `PENDING → CONFIRMING → COOKING → DELIVERING → COMPLETED`
  (`CANCELLED` from any non-terminal).
- `PENDING` now means **awaiting VNPay payment only**. A COD order is persisted
  directly as `CONFIRMING` (it has no online payment step); a VNPay order stays
  `PENDING` until `payment.completed`, then moves to `CONFIRMING` (not `COOKING`).
- The restaurant **accepts** the order to advance `CONFIRMING → COOKING`. This is
  the existing `PATCH /api/v1/orders/:id/status` with `status=COOKING`, but gated:
  only the owning restaurant or admin may make that specific move (the customer,
  though order owner, cannot self-accept). `Order.confirmByRestaurant()` expresses
  the transition in the aggregate.
- New domain transition table adds `CONFIRMING: [COOKING, CANCELLED]` and changes
  `PENDING: [CONFIRMING, CANCELLED]`.
- **Unconfirmed-order timeout sweep** (`expire-unconfirmed-orders` slice, mirrors
  the VNPay sweep): a worker cancels orders left `CONFIRMING` longer than
  `ORDER_CONFIRM_TIMEOUT_MS` (default 900000 = 15 min), emitting
  `order.status.changed` + `order.closed` via the outbox. Concurrency-safe: a real
  restaurant confirm racing the sweep wins the optimistic-version CAS.

### 2. Bounded, server-side-filtered board queries

Every board query is now "newest-first, capped" by `ORDER_BOARD_LIMIT` (env,
default 20), instead of unbounded `findMany`:

- Customer `GET /orders` and restaurant `GET /orders/restaurant/:id` add `take`.
- Shipper `GET /orders/deliveries/active` now takes a `scope` query param and
  filters **server-side** (it used to return EVERY `COOKING`/`DELIVERING` order in
  the system — the 32,000-row bug):
  - `scope=available` (default): unassigned `COOKING` orders only.
  - `scope=mine`: orders assigned to the calling shipper (`x-user-id`),
    `COOKING` + `DELIVERING`.
  The shipper "Đơn khả dụng" page fetches both (`available` for the list, `mine`
  for the "Tôi đang giao" count); the "Đơn của tôi" page fetches `mine`.
- New composite indexes for the capped queries:
  `Order(customerId, createdAt)`, `Order(restaurantId, createdAt)`,
  `Order(assignedShipperId, createdAt)`.

### 3. Migrations + env

- order-service migration `20260627100000_add_confirming_status_and_board_indexes`:
  `ALTER TYPE "OrderStatus" ADD VALUE 'CONFIRMING'` + the three composite indexes.
- user-profile-service migration `20260627100000_add_confirming_status`: the order
  snapshot read-model enum gains `CONFIRMING` (otherwise a `CONFIRMING` snapshot
  write fails). Its `activeOrders` stat now counts `CONFIRMING` too.
- New compose env on order-service: `ORDER_CONFIRM_TIMEOUT_MS=900000`,
  `ORDER_CONFIRM_SWEEP_INTERVAL_MS=60000`, `ORDER_BOARD_LIMIT=20`.
- These are additive Postgres enum/index migrations applied by each image's
  `prisma migrate deploy` on boot. **No Keycloak realm change**, so NO
  `docker compose down -v` is required — `docker compose up -d --build
  order-service user-profile-service` is enough to apply them.

### 4. Frontend

- `OrderStatus` (web `lib/types.ts`) + state-machine constants gain `CONFIRMING`.
  Labels: `PENDING` → "Chờ thanh toán", `CONFIRMING` → "Chờ nhà hàng xác nhận",
  `COOKING` → "Đang chuẩn bị". Stepper flow is now 5 steps.
- Restaurant "Đơn đến": default/primary tab is `CONFIRMING`; the confirm button
  ("Xác nhận đơn") moves `CONFIRMING → COOKING`. `PENDING` (unpaid VNPay) is not a
  tab (the restaurant has nothing to act on yet).
- `client.listDeliveries(scope)` passes `?scope=available|mine`.

### Verification status

Verified: `pnpm lint` (all 8 workspaces) and `pnpm --filter @food-delivery/web
build`. A live `docker compose up -d --build` migration + smoke run against the
large `evaluation` dataset was NOT performed in this code pass — do it on the
`evaluation` branch after merging, where the mock data lives.

## Backend Decisions

### API Gateway

- NestJS gateway on port 5000.
- CORS is enabled only at the gateway. Downstream services keep CORS off.
- Local CORS origins are the four frontend app ports: `http://localhost:3000`,
  `http://localhost:3001`, `http://localhost:3002`, and
  `http://localhost:3003`.
- `bodyParser: false` is required so proxy middleware can stream POST/PUT/PATCH
  bodies to downstream services.
- Gateway strips client-sent `x-user-*` headers and re-injects trusted
  `x-user-id`, `x-user-email`, and `x-user-roles` from a verified token.
- Accepted auth tokens:
  - Keycloak RS256 access tokens from issuer
    `http://localhost:8080/realms/food-delivery`, JWKS fetched from
    `KEYCLOAK_JWKS_URI` (`http://keycloak:8080/...` inside Docker), roles read
    from `realm_access.roles` / client roles and filtered to
    `admin`, `customer`, `restaurant`, `shipper`.
- The canonical customer role remains `customer`; no separate `user` role was
  added.
- Public routes: `GET /api/v1/restaurants/**`.
- Protected routes: all cart routes, all order routes, all chat routes, all
  user-profile routes, and restaurant writes.
- Payment callback routes (`/api/v1/payments/**`) are proxied publicly so VNPay
  can call IPN/return through the gateway. The internal create-payment command is
  protected downstream by `x-internal-api-key` in payment-service.
- Downstream timeout is controlled by `PROXY_TIMEOUT_MS`.

### Restaurant Service

- NestJS app on port 5001.
- DDD domain is framework-free: `Restaurant`, `Menu`, and `MenuItem` entities
  plus repository ports.
- Prisma lives in infrastructure with data mappers and repository adapters.
- CQRS write paths go through commands, domain entities, and repositories.
- Query paths read directly from Prisma and select only needed columns.
- Model is `Restaurant -> Menu -> MenuItem`.
- Nested menu item routes validate parent relationships. Mismatched
  restaurant/menu/item paths return 404 instead of writing silently.
- Money uses integer `priceMinor` values. For this project it is VND as whole
  minor-unit integers.
- Menu item availability is now backend-backed:
  `PATCH /api/v1/restaurants/:restaurantId/menus/:menuId/items/:itemId/availability`
  with `{ "isAvailable": boolean }`.
- `MenuItemUpdatedEvent` is now published (transactional outbox) when a menu
  item's price or availability changes — see the 2026-06-26 pass. cart-service
  consumes it. The `update-menu-price` / `update-menu-availability` handlers write
  the item change and the event in one transaction.

### Cart Service

- NestJS app on port 5002.
- Cart state is stored in Redis under `food_delivery:cart:{userId}` with `SETEX`
  and a 24 hour sliding TTL.
- `Cart` aggregate enforces the single-restaurant rule and server-calculated
  totals.
- Add-item accepts only `restaurantId`, `menuItemId`, and `quantity`.
- The service calls `restaurant-service` directly to fetch authoritative item
  name, price, and availability. It does not trust client-supplied money.
- `customerId` comes only from gateway-injected `x-user-id`.
- Checkout accepts `paymentMethod` (`COD` or `VNPAY`), emits
  `CartCheckoutEvent` to `cart_checkout_queue`, then clears the cart
  best-effort.
- Redis and RabbitMQ failures are surfaced as clean 503 responses where possible;
  `/health` does not depend on Redis.
- As of 2026-06-26 cart-service is a HYBRID app: it also CONSUMES
  `menu.item.updated` (with DLQ/backoff retry) and revalidates affected carts.
  Checkout now publishes with PUBLISHER CONFIRMS via `RabbitGateway` (no longer
  the non-confirm `ClientProxy`); a confirmed publish is what gates clearing the
  cart. A true transactional outbox doesn't apply here (Redis, no SQL tx); the
  publish-then-clear design keeps the cart on a publish failure.

### Order Service

- NestJS hybrid app on port 5003: HTTP API plus RabbitMQ consumer.
- Consumes `CartCheckoutEvent` from `cart_checkout_queue` with manual ACK.
- Creates orders idempotently using both `ProcessedEvent(eventId)` and unique
  `Order.cartId` in one Prisma transaction.
- Payment branch (as of 2026-06-27 both go through restaurant acceptance first):
  - `COD`: order is created and advanced from `PENDING` to `CONFIRMING`
    ("chờ nhà hàng xác nhận"). `COOKING` ("Đang chuẩn bị") is reached only after
    the restaurant accepts the order.
  - `VNPAY`: order-service calls payment-service internally to create a VNPay
    sandbox payment URL, stores it on the order, and keeps the order `PENDING`
    (awaiting payment).
- Consumes `PaymentCompletedEvent` from `payment_completed_queue`; when amount
  matches the order total, a pending VNPay order moves to `CONFIRMING` (then the
  restaurant accepts it into `COOKING`).
- Publishes compact profile read-model events to `user_profile_queue`:
  - `OrderCreatedEvent` (`order.created`) after a new order is persisted. The
    event includes the persisted initial status, payment method, delivery
    address, total, and frozen order lines.
  - `OrderStatusChangedEvent` (`order.status.changed`) after payment completion
    or status updates change the order status. Shipper assignment alone no
    longer emits a status event because it no longer changes the order status.
    The event repeats the compact order snapshot so consumers can upsert
    idempotently.
- `Order` aggregate owns status transitions and recomputes total money from
  order lines.
- Customer query endpoints are owner-scoped by `x-user-id`; other users see 404.
- Restaurant and shipper boards now use backend order routes:
  - `GET /api/v1/orders/restaurant/:restaurantId` for restaurant/admin users.
  - `GET /api/v1/orders/deliveries/active` for shipper/admin users.
  - `PATCH /api/v1/orders/:id/assignment` for shipper/admin users to claim a
    `COOKING`/preparing order and set
    `assignedShipperId/assignedShipperName`. Assignment no longer advances the
    order to `DELIVERING`; it only reserves the order for that shipper so it
    disappears from other shippers' available board.
- When delivery assignment succeeds, order-service publishes
  `DeliveryAssignedEvent` (`delivery.assigned`) to `chat_lifecycle_queue`.
  chat-service consumes it and opens exactly two conversations for the order:
  shipper/customer and shipper/restaurant.
- When an order reaches `COMPLETED` or `CANCELLED`, order-service publishes
  `OrderClosedEvent` (`order.closed`) to `chat_lifecycle_queue`. chat-service
  consumes it and closes every conversation for that order.
- Status flow: `PENDING (awaiting VNPay payment) -> CONFIRMING (chờ nhà hàng xác
  nhận) -> COOKING/preparing -> DELIVERING -> COMPLETED`, and `CANCELLED` from
  non-terminal states. COD orders start at `CONFIRMING`; the restaurant accepts
  `CONFIRMING -> COOKING` (owning restaurant / admin only). Orders left
  `CONFIRMING` past `ORDER_CONFIRM_TIMEOUT_MS` are auto-cancelled by the
  `expire-unconfirmed-orders` sweep. All board queries are capped at
  `ORDER_BOARD_LIMIT` (default 20) and the shipper board is `scope`-filtered
  server-side. See the 2026-06-27 section above.
- The `COOKING -> DELIVERING` transition is guarded by a two-sided pickup
  handoff:
  - `restaurantHandoffConfirmedAt` is set when the restaurant clicks
    "Đã giao cho tài xế".
  - `shipperPickupConfirmedAt` is set when the assigned shipper clicks
    "Đã nhận hàng".
  - The order moves to `DELIVERING` only after both timestamps are present.
    Either side can confirm first; the first confirmation leaves the order in
    `COOKING`.
- `PATCH /api/v1/orders/:id/status` still uses the domain state machine for
  ordinary transitions, but intercepts `COOKING -> DELIVERING` to record the
  two handoff confirmations. Customers remain owner-scoped; operational roles
  (`admin`, `restaurant`, `shipper`) can update cross-role board orders. This is
  coarse role handling, not full restaurant ownership authorization. Shipper
  pickup confirmation is scoped to the assigned shipper.
- Order rows include nullable `assignedShipperId`, `assignedShipperName`,
  `restaurantHandoffConfirmedAt`, and `shipperPickupConfirmedAt`.
  The order-service still does not call user-profile-service or
  restaurant-service for board display-name enrichment, so cross-role board
  names currently fall back to short labels derived from IDs.
- Migration `20260624170000_add_delivery_handoff_confirmations` adds the two
  handoff timestamp columns. Migration `20260626090000_add_version_and_outbox`
  adds the `version` optimistic-lock column + the `OutboxMessage` table.
- As of 2026-06-26 the shipper/handoff fields + `version` live IN the `Order`
  aggregate (no raw `updateMany` around the domain); all four outbound events go
  through the transactional outbox + confirmed relay; both consumers use
  DLQ/backoff retry; status updates enforce per-order resource ownership
  (`x-restaurant-id` for the restaurant, assigned shipper for the driver). The
  earlier "remaining hardening" (DLQ, retry backoff, resource authorization) is
  done. See the 2026-06-26 section above.

### Payment Service

- NestJS app on port 5004.
- Generates VNPay sandbox URLs for internal order-service calls only. The command
  endpoint requires `x-internal-api-key`; browser traffic cannot create payment
  URLs directly.
- VNPay request signing uses HMAC SHA512 over sorted query parameters. Amount is
  sent to VNPay as VND * 100, while the app stores money as integer VND.
- `GET /api/v1/payments/vnpay/ipn` verifies VNPay checksum and publishes
  `PaymentCompletedEvent` to `payment_completed_queue` on successful
  transactions (`vnp_ResponseCode=00` and `vnp_TransactionStatus=00`).
- `GET /api/v1/payments/vnpay/return` verifies the checksum for browser return
  context and redirects users back to the customer app order page. Order state is
  still updated by IPN, not by browser return.
- Sandbox config lives in Docker Compose for local development. Do not use the
  sandbox terminal/hash secret for production payments.

### Chat Service

- NestJS app on port 5005.
- Hybrid app: HTTP API plus RabbitMQ consumer for chat lifecycle events.
- Owns a separate PostgreSQL database `chat_db` through Prisma; it does not
  write into order-service tables.
- HTTP API is proxied through the gateway under `/api/v1/chats/**`; all chat
  routes are protected by gateway JWT validation.
- Conversations are order-scoped and unique by `(orderId, kind)`.
- Conversation lifecycle is automatic:
  - `delivery.assigned` opens/upserts both allowed conversations as `OPEN`.
  - `order.closed` marks conversations for the order as `CLOSED` and sets
    `closedAt`.
  - Closed conversations remain readable but reject new messages.
- Supported conversation kinds:
  - `SHIPPER_CUSTOMER` for shipper/customer messages.
  - `SHIPPER_RESTAURANT` for shipper/restaurant messages.
- Tables:
  - `Conversation`: `orderId`, `kind`, `status`, nullable `customerId`,
    `restaurantId`, `shipperId`, nullable `closedAt`, timestamps.
  - `ChatMessage`: `conversationId`, `senderId`, `senderRole`, optional
    `senderName`, `body`, `createdAt`.
- Current endpoints:
  - `GET /api/v1/chats/conversations?orderId=&restaurantId=`
  - `GET /api/v1/chats/conversations/:conversationId/messages`
  - `POST /api/v1/chats/conversations/:conversationId/messages`
- There is intentionally no browser-facing "create conversation" route; chat
  threads are created only by order lifecycle events.
- The service trusts only gateway-injected `x-user-id` and `x-user-roles` for
  identity. Clients never provide `senderId`.
- Access is role-specific and kind-scoped. Customers can list/read/send only the
  `SHIPPER_CUSTOMER` conversation where `customerId` matches the trusted
  `x-user-id`. Restaurants can list/read/send only the `SHIPPER_RESTAURANT`
  conversation for their trusted `x-restaurant-id`. The assigned shipper can
  access both conversations for the order. Admin keeps override access for
  operational inspection.
- Delivery/order authorization is intentionally coarse for now: chat-service
  does not call order-service to verify that a conversation's `orderId` belongs
  to those participants. This mirrors the current cross-role board constraints
  and should be hardened when resource ownership is modeled.

### User Profile Service

- NestJS hybrid app on port 5006: HTTP profile API plus RabbitMQ consumer.
- Owns a separate PostgreSQL database `user_profile_db` through Prisma; it does
  not write into Keycloak, order-service tables, or chat-service tables.
- Keycloak remains the identity provider. The canonical application user id is
  the Keycloak access-token `sub`, forwarded by the gateway as `x-user-id`.
- HTTP API is proxied through the gateway under `/api/v1/users/**`; all routes
  are protected by gateway JWT validation.
- Current endpoints:
  - `GET /api/v1/users/me`: upserts/returns the current app profile, refreshes
    `email`, `roles`, and `lastSeenAt` from trusted gateway headers, and embeds
    current order stats.
  - `PATCH /api/v1/users/me`: updates only app-local profile fields
    `displayName`, `phone`, and `defaultAddress`; `userId`, `email`, and roles
    remain token-derived.
  - `GET /api/v1/users/me/orders?limit=`: returns compact order snapshots for
    the authenticated user, newest first. Default limit is 50, max is 100.
  - `GET /api/v1/users/me/stats`: returns totals derived from snapshots:
    active/completed/cancelled counts, total spent on completed orders, average
    completed order value, last order/completion timestamps, and favorite
    restaurant id by completed-order count.
- Tables:
  - `UserProfile`: `userId`, optional `email`, optional app-local
    `displayName`, `phone`, `defaultAddress`, `roles`, nullable `lastSeenAt`,
    timestamps.
  - `UserOrderSnapshot`: `orderId`, `cartId`, `customerId`, `restaurantId`,
    status, payment method, total, item count, frozen line-item JSON,
    `deliveryAddress`, `orderedAt`, nullable `completedAt`/`cancelledAt`,
    `lastEventAt`, timestamps.
  - `ProcessedEvent`: one row per consumed order profile event for idempotency.
- Consumes `order.created` and `order.status.changed` from
  `user_profile_queue` with manual ACK. Duplicate `eventId` is ignored; transient
  Prisma/connectivity errors are requeued.
- The frontend Keycloak callback best-effort calls `GET /api/v1/users/me` after
  successful login/register. Failure to sync profile does not block login.
- This service is intentionally minimal for storage efficiency: it keeps compact
  order snapshots and aggregate statistics rather than duplicating the full order
  aggregate or owning auth credentials.

## Frontend Decisions

- App is `@food-delivery/web` at `apps/web`. It is one Vite/React codebase with
  four app flavors selected by `VITE_APP_KIND`.
- Login/register:
  - Primary auth is Keycloak Authorization Code + PKCE through realm
    `food-delivery` and public client `food-delivery-web`.
  - Normal login first redirects through Keycloak logout and then continues from
    `/login?kc_continue=1` to the authorization endpoint with `prompt=login`.
    This clears the previous Keycloak SSO account before showing the credential
    screen, so role-specific apps can switch from customer/admin to
    restaurant/shipper accounts. The stored `id_token` is passed as
    `id_token_hint` on that logout hop so Keycloak logs out silently instead of
    showing its "Do you want to log out?" confirmation page.
  - Logout always performs RP-initiated logout (`end_session_endpoint` with
    `id_token_hint`) to clear the Keycloak SSO session, so the next login is clean
    and the confirmation page does not reappear.
  - `/auth/callback` exchanges the code for tokens, extracts roles, verifies
    that the token has the current app's role, then stores the access token,
    refresh token, id token, and access-token expiry in Zustand for gateway calls.
  - The callback page is guarded as a one-shot effect because React StrictMode in
    dev can run `useEffect` twice; without the guard the first pass consumes the
    PKCE session and the second pass reports an invalid/expired state.
  - Registration is exposed only in the customer app and creates customer users
    by default. Restaurant, shipper, and admin accounts are seeded in Keycloak.
  - After successful login/register, the callback best-effort calls
    `GET /api/v1/users/me` so user-profile-service creates/refreshes the app
    profile from trusted Keycloak-derived gateway headers.
  - The old sample-account bypass button was removed. Protected frontend calls
    require a Keycloak access token; persisted legacy demo sessions are discarded
    on app load.
  - The session is kept alive proactively: a background timer
    (`useTokenAutoRefresh`, mounted once in `App`) refreshes the access token ~30s
    before expiry and self-reschedules, which also keeps Keycloak's SSO idle timer
    from expiring while a tab is open. Protected calls additionally refresh
    reactively when the stored expiry is within 30 seconds, and retry once on a
    401 (only re-sending when refresh produced a new token).
  - All refresh paths (timer, proactive, 401 retry) go through a single-flight
    refresh in the store so concurrent callers never reuse a rotating refresh
    token. Refresh clears the session ONLY on a definitive `invalid_grant`;
    transient errors (network/timeout/5xx/429) keep the session and are retried,
    so a momentary blip no longer logs the user out. A logout/login during an
    in-flight refresh does not resurrect the old session.
  - Persisted sessions without a refresh token are discarded on app load.
- `system` runs on port 3000. It keeps login, only permits the `admin` role, and
  routes to `/system` by default. It has two main screens:
  - Admin Dashboard (`/admin`) for managing demo users, restaurants, and shippers.
  - System Dashboard (`/system`) for app/API, infrastructure, database metrics,
    service topology, and request/event inspection.
- `customer` runs on port 3001 and exposes only customer routes.
- Customer checkout lets the user choose `COD` or `VNPAY`. Because checkout is
  still event-driven (`cart-service` returns `cartId`, not `orderId`), the UI
  polls the customer order list by `cartId`; for VNPay it redirects to the
  returned `paymentUrl` once order-service has created the pending order.
- `restaurant` runs on port 3002 and exposes only restaurant routes.
- `shipper` runs on port 3003 and exposes only shipper routes.
- Built backend endpoints always call the real gateway on `http://localhost:5000`.
- There is no app-level data-source toggle anymore; local runs assume Docker
  backend services are running.
- Features with no backend endpoint still use a frontend-only extension layer:
  reviews. Reviews were explicitly skipped in the 2026-06-23 backend-route
  completion pass.
- Restaurant-wide incoming order boards, shipper delivery boards, shipper
  assignment, cross-role status updates, and menu item availability toggles now
  call backend routes through the gateway.
- Delivery UI now models pickup as a two-sided handoff:
  - Shipper "Đơn khả dụng" shows unassigned `COOKING`/preparing orders.
  - Shipper "Nhận đơn" only assigns the order and opens chat; the order remains
    `COOKING` and disappears from other shippers' available list.
  - Shipper active deliveries include assigned `COOKING` orders so the driver
    can travel to the restaurant and click "Đã nhận hàng".
  - Restaurant incoming orders show "Đã giao cho tài xế" once a shipper is
    assigned. Only after both restaurant and shipper confirmations does the
    order display as `DELIVERING`.
  - While `DELIVERING`, shipper can click "Đã giao xong" (`COMPLETED`) or
    "Không liên hệ được" (`CANCELLED`).
- Chat now uses backend `chat-service` routes and frontend HTTP polling. The
  conversations are opened automatically when a shipper claims an order and
  closed automatically when the order is completed or cancelled. Customer order
  detail can open the existing shipper/customer chat once an order has an
  assigned shipper, and the customer messages page lists only that
  shipper/customer thread. Restaurant incoming orders can open the existing
  shipper/restaurant chat once a shipper is assigned, and the restaurant messages
  page lists only that restaurant/shipper thread. Shipper active deliveries and
  the shipper messages page can open both existing chats.
- Real WebSocket/SSE is still planned; current chat refresh is polling.
- The system app visualizes HTTP hops and event flow, including
  Keycloak, `user-profile-service`, `chat-db`, and `user-profile-db` in the
  topology. System dashboard summary metrics now reflect API ports 5000-5006
  and all four PostgreSQL databases instead of the older 5000-5004 / two-DB
  view. Role-specific apps no longer expose the system dock/sidebar route.
- `chat_lifecycle_queue` is represented in frontend constants alongside
  `cart_checkout_queue`, `payment_completed_queue`, and `user_profile_queue`.
- Important limitation: the current activity log is still an in-browser,
  current-session visualization driven by frontend API calls. It is not yet a
  backend-wide telemetry collector and does not automatically ingest activity
  from other origins/ports unless those flows are performed in the same app
  session or a real telemetry pipeline is added.

## Dockerization Decision

The full backend runs in Docker. This is the supported local backend mode.

Reason: restaurant-service, order-service, chat-service, and
user-profile-service use Prisma in a pnpm monorepo. On host, `@prisma/client`
generation can clobber the other service's client. On Windows, the query engine
DLL can also be locked by a running service. Docker gives each service its own
generated client and engine.

The Prisma-backed service Dockerfiles keep an intact workspace stage so Prisma's
generated `.prisma/client`, native engine, and CLI are present. Images are larger
than ideal, but reliable for local work. Slimmer images are a later task.

Keycloak runs as a Docker Compose service using
`quay.io/keycloak/keycloak:25.0.6` with `start-dev --import-realm`. The realm
file is committed at `config/keycloak/food-delivery-realm.json`. Existing
Keycloak volumes are not overwritten by import; use `docker compose down -v`
when changing seeded realm users/roles/clients locally.

## Known Gaps

- Resource ownership is fully modeled for restaurants: every restaurant has its
  own Keycloak operator account (`restaurant_id` claim → trusted
  `x-restaurant-id`), and ownership is enforced on the order board, order
  status/cancel, AND every menu write — plus the per-order checks in order/chat
  and assigned-shipper checks. Still missing: a persisted shipper ROSTER (shippers
  are one seeded account, first-come assignment) and production identity-provider
  hardening (the realm is a demo realm).
- Reviews remain simulated in the frontend apps.
- Chat is persisted and lifecycle-managed through chat-service but still lacks
  WebSocket/SSE, unread counts, attachments, and moderation. Customer/restaurant
  access is now role + conversation-kind scoped, and restaurant access is
  owner-scoped via `x-restaurant-id`; order↔conversation participant
  cross-checking beyond lifecycle events is still not done.
- Cross-role order board names are fallback labels from IDs until order-service
  enriches them from user-profile-service and restaurant-service.
- `apps/web` frontend apps are not dockerized yet, and the frontend system
  dashboard does not yet visualize `menu_item_updated_queue` or the new
  DLQ/retry queues.
- ESLint/Prettier are not configured; `lint` currently means TypeScript
  type-checking for most workspaces.
- No automated test suite is committed yet.
- Host-mode Prisma remains fragile until each service uses a separate Prisma
  generated client output directory.

Resolved in the 2026-06-26 passes (see the dedicated sections above):
transactional outbox + confirmed relay (order, restaurant), publisher confirms on
every producer, per-queue DLQ + exponential-backoff retry, VNPay-PENDING timeout
saga compensation, the `Order` aggregate owning delivery/handoff state with
optimistic concurrency, the `MenuItemUpdatedEvent` restaurant→cart flow, AND (the
follow-up pass) per-restaurant operator accounts + ownership on the order
board/status/menu writes, VNPay completion on the signature-verified return URL
(works on localhost + deploy), token-lifespan/login-flow fixes, and the
`QUEUE_NAMES` queue-name contract.

See `PLAN.md` for the feature and technology roadmap.

## Verification Targets

Common checks:

```bash
pnpm install
pnpm lint
pnpm --filter @food-delivery/web build
docker compose up -d --build
docker compose ps
```

2026-06-24 handoff/change verification performed:

```bash
pnpm --filter @food-delivery/order-service lint
pnpm --filter @food-delivery/web build
docker compose up -d --build order-service
docker exec restaurant-service-container node prisma/seed.js
```

Additional live workflow check used a temporary order inserted into `order_db`
and direct order-service calls with trusted `x-user-*` headers:

- `PATCH /api/v1/orders/:id/assignment` returned status `COOKING`.
- Shipper `PATCH /api/v1/orders/:id/status` with `DELIVERING` returned status
  `COOKING` and set `shipperPickupConfirmedAt`.
- Restaurant `PATCH /api/v1/orders/:id/status` with `DELIVERING` then returned
  status `DELIVERING`; the DB row had both handoff timestamps.
- Temporary order/chat/profile read-model test rows were removed afterwards.

2026-06-25 Keycloak login/refresh fix verification performed:

```bash
pnpm --filter @food-delivery/web lint     # tsc --noEmit, passes
pnpm --filter @food-delivery/web build    # tsc + vite build, passes
```

- Live Keycloak (`quay.io/keycloak/keycloak:25.0.6`) confirmed up; admin API
  checked client `food-delivery-web` post-logout redirect URIs (`/login*` on
  3000-3003), `revokeRefreshToken=false`, and realm lifespans
  (`accessTokenLifespan=300`, `ssoSessionIdleTimeout=1800`,
  `ssoSessionMaxLifespan=36000`).
- The change is frontend-only; no backend service or realm file was modified. A
  full browser login/logout/idle walkthrough still needs a manual pass with the
  Vite apps running against the live gateway + Keycloak.

2026-06-25 seed/auth-refresh verification performed:

```bash
pnpm --filter @food-delivery/restaurant-service lint
pnpm --filter @food-delivery/web lint
DATABASE_URL='postgresql://food_delivery_user:SecurePassword123@localhost:5431/restaurant_db?schema=public' pnpm --filter @food-delivery/restaurant-service db:seed
docker compose up -d --build restaurant-service
curl http://localhost:5001/health
curl http://localhost:5000/api/v1/restaurants/d1beac85-5329-47db-9029-ced5cb32d868/menus
```

Live smoke checks:

- `restaurant_db` had `0` restaurants with IDs matching `seed-restaurant-%`
  after refresh.
- Direct `POST http://localhost:5002/api/v1/cart/items` with
  `restaurantId=d1beac85-5329-47db-9029-ced5cb32d868` and
  `menuItemId=d2e1b988-0b57-4b6b-a968-d800b8988ab0` returned 200.
- Direct COD checkout for `seed-test-customer` created an order with status
  `COOKING` and restaurant UUID
  `d1beac85-5329-47db-9029-ced5cb32d868`; the smoke-test order, profile
  snapshot/profile, processed-event rows created during the check, and cart were
  removed afterwards.

When checking individual Prisma-backed services on the host, run restaurant,
order, chat, and user-profile service lint/build commands sequentially. Running
their `prisma generate` steps in parallel can clobber the shared host
`@prisma/client`.

Expected health endpoints:

- `GET http://localhost:5000/health`
- `GET http://localhost:5001/health`
- `GET http://localhost:5002/health`
- `GET http://localhost:5003/health`
- `GET http://localhost:5004/health`
- `GET http://localhost:5005/health`
- `GET http://localhost:5006/health`
- `GET http://localhost:8080/realms/food-delivery/.well-known/openid-configuration`

## Troubleshooting

- Port already allocated: change the host-side port in `docker-compose.yml` and
  update any host-mode connection strings. Do not change container-internal ports
  unless service env is also updated.
- Container cannot reach a dependency: check that the URL uses Docker service
  names, not `localhost`.
- Protected requests return 401 with Keycloak login: check Keycloak is running,
  the token issuer is `http://localhost:8080/realms/food-delivery`, gateway
  `KEYCLOAK_JWKS_URI` points to `http://keycloak:8080/...` inside Docker, and
  the user has the current app role.
- Protected requests after the 2026-06-25 refresh-token change may require one
  new login if the browser still has an older persisted session without a
  refresh token. New Keycloak sessions store the refresh token and auto-refresh
  expired access tokens.
- Auto-logout while actively using the app: should no longer happen. The
  background timer (`useTokenAutoRefresh`) refreshes before the access token
  expires and resets the Keycloak SSO idle window. If a user is still logged out
  mid-session, check the refresh actually returns 200 (DevTools → token endpoint)
  and that the failure is not a real `invalid_grant` (only that clears the
  session); transient 5xx/429/network errors are retried, not logged out. After
  `ssoSessionMaxLifespan` (10h by default) a fresh login is expected.
- Keycloak still shows a "Do you want to log out?" page: this happens only when
  no `id_token_hint` is available — e.g. a legacy persisted session from before
  the id-token change, or the FIRST login on a second app port (separate
  `localStorage`, so it has no stored `id_token`). Log in once on that app (or log
  out of the other app, which now clears SSO) and subsequent logins are silent.
- Keycloak callback stays on `Đang hoàn tất đăng nhập ...`: rebuild/restart the
  Vite app so the callback fix is loaded, then check the rendered error message.
  The token exchange has a 15 second timeout; if it reports redirect/origin
  issues, verify the Keycloak client has redirect URIs and web origins for the
  app port. Existing Keycloak volumes do not re-import realm file changes; use
  `docker compose down -v` only when you intentionally want to reset local
  Keycloak/data volumes.
- Keycloak login only asks for the old account's password: the browser still has
  a Keycloak SSO session. The login flow clears it through the logout endpoint
  first (silently when an `id_token_hint` is available). If Keycloak shows
  `Invalid redirect uri` during that hop, update client `food-delivery-web` so
  Valid post logout redirect URIs include `http://localhost:3000/login*`,
  `:3001/login*`, `:3002/login*`, and `:3003/login*`, or reset volumes to
  re-import the updated realm file.
- Frontend CORS error: the app origin must be in gateway `CORS_ORIGINS`.
  Compose allows `http://localhost:3000`, `:3001`, `:3002`, and `:3003`.
- Host-run service binds the wrong port: an ambient shell `PORT` can override
  `.env`. Unset it or set the intended port explicitly.
- Host-run Prisma loads the wrong models: regenerate the target service client
  immediately before running that service. Prefer Docker for the full backend.
  Root `pnpm build` and `pnpm lint` are intentionally serialized so Prisma
  generation does not clobber another service during local checks.

## Observability And Load Testing

Added 2026-06-26 after a design review (`/grill-with-docs`). This section is the
canonical vocabulary and the locked decisions for the monitoring/observability
and load-testing work. The execution plan lives in `PLAN.md`; the two test-only
security bypasses are recorded in `docs/adr/`.

### Language

**System Under Test (SUT)**:
The dockerized backend reached through the api-gateway. The host-run Vite
frontends (3000-3003) and the external VNPay sandbox are NOT part of the SUT.
_Avoid_: "the system", "the app" (ambiguous with the frontends).

**Virtual User (VU)**:
One simulated concurrent client driven by k6. Each VU carries its own identity
(`sub = lt-cust-NNNNN`) and its own access token. "100/200/500 concurrent users"
means 100/200/500 VUs.
_Avoid_: "user" when you mean a VU, "thread", "connection".

**Dev token**:
A self-signed HS256 JWT minted by the load test with the gateway `JWT_SECRET`.
The gateway's `verifyDevToken` path accepts it before trying Keycloak, so VUs
authenticate without the IdP. See `docs/adr/0001`.
_Avoid_: "Keycloak token" (that is the real RS256 token from the login flow).

**Async lag**:
The wall-clock delay from `POST /cart/checkout` returning to the order becoming
visible on `GET /orders`. It spans the outbox relay poll + RabbitMQ + the
order-service consumer, and is invisible to a single k6 HTTP timing — it is
measured by polling.
_Avoid_: "latency" unqualified (reserve that for synchronous HTTP timing).

**RED metrics**:
Per-service Rate / Errors / Duration, exposed by each NestJS service on
`/metrics` and scraped by Prometheus. Used to localise a bottleneck to a
specific service+endpoint.
_Avoid_: "app metrics", "custom metrics".

**Bottleneck knob**:
A configuration value (env var) that throttles throughput and is the independent
variable of a "find the cause of the bottleneck" experiment: `RABBITMQ_PREFETCH`,
`OUTBOX_POLL_INTERVAL_MS`, DB `connection_limit`, service replica count.
_Avoid_: "setting", "flag" (reserve "flag" for boolean feature toggles).

**Staged run** / **Breakpoint run**:
Staged run = one k6 `ramping-vus` execution with 100/200/500 plateaus held long
enough to read stable percentiles. Breakpoint run = a continuous ramp past 500
to find the knee where the SUT breaks.
_Avoid_: "load test" unqualified.

### Locked decisions (design review 2026-06-26)

1. **SUT scope** — full state machine with a stubbed VNPay (all four queues:
   `cart_checkout` -> order -> `payment_completed` -> `chat_lifecycle` +
   `user_profile`). Real VNPay is never driven under load.
2. **Token strategy** — Hybrid: dev-token HS256 (unique `sub` per VU) for the
   main business load; a small separate scenario hits Keycloak's `/token` endpoint
   to characterise the IdP. See `docs/adr/0001`.
3. **Seed shape** — ~1000 rows per database, tied to the VU identities
   (`lt-cust-NNNNN`) so every VU starts with real order history; ~150 restaurants
   / ~1000 menu items as the browse surface.
4. **Methodology** — fix-first by user decision. Bottleneck points are turned into
   env knobs (default = sensible tuned value, flippable back to the naive value so
   a before/after is still possible).
5. **Observability depth** — Tier 2: infra metrics (Prometheus + Grafana +
   cAdvisor + node-exporter + postgres-exporter + redis-exporter + RabbitMQ
   prometheus plugin + k6) PLUS per-service RED metrics and queue/consumer-lag.
   No distributed tracing.
6. **Load profile** — one staged run (100/200/500 with 4-min holds) + one
   breakpoint run; browse-heavy traffic mix; k6 thresholds as pass/fail SLOs.
7. **Payment stub** — `PAYMENT_FAKE_MODE` env in payment-service, OFF by default,
   test-only completion endpoint. See `docs/adr/0002`.

### Phase 1 status — Observability stack (DONE 2026-06-26)

Phase 1 shipped as an overlay, not as changes to the base compose workflow:

- `docker-compose.observability.yml` adds Prometheus, Grafana, cAdvisor,
  node-exporter, postgres-exporter for `restaurant_db` / `order_db` / `chat_db` /
  `user_profile_db`, redis-exporter, and a RabbitMQ prometheus-plugin overlay.
- `observability/prometheus/prometheus.yml` scrapes every source every 5 seconds
  and starts Prometheus with remote-write receiver enabled for k6 Phase 3
  (`http://localhost:9090/api/v1/write`).
- `observability/grafana/provisioning/**` provisions the Prometheus datasource
  and dashboard provider. Dashboards live in `observability/grafana/dashboards/`:
  **FoodDelivery System Overview** and **FoodDelivery Service RED**.
- `observability/rabbitmq/enabled_plugins` enables
  `[rabbitmq_management,rabbitmq_prometheus]` only when the overlay is active.
- `packages/observability` is the shared Prometheus helper package. It ships JS
  runtime files plus `.d.ts` types (instead of raw TS decorators) so it matches
  this repo's raw workspace package/runtime pattern.
- All 7 backend HTTP processes expose root `/metrics`: `api-gateway`,
  `restaurant-service`, `cart-service`, `order-service`, `payment-service`,
  `chat-service`, and `user-profile-service`. Metrics include prom-client default
  Node/process metrics plus HTTP RED:
  `http_requests_total{service,method,route,status_code}` and
  `http_request_duration_seconds_bucket{service,method,route,status_code}`.

Phase 1 live verification completed on 2026-06-26:

- Sequential lint passed for all 7 backend services. Do not run Prisma-service
  lint in parallel for this check; concurrent `prisma generate` can overwrite the
  shared local `@prisma/client` and produce false model errors.
- `docker compose -f docker-compose.yml -f docker-compose.observability.yml config`
  passed.
- `docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build`
  rebuilt/recreated the backend + overlay successfully. During verification,
  `node-exporter` initially failed with `/:/host:ro,rslave` because this host's
  root mount is not shared/slave; the overlay now uses read-only `/:/host:ro`.
  cAdvisor's host port mapping was also removed because local `8081` was already
  held; Prometheus scrapes it through Docker DNS at `cadvisor:8080`.
- All 17 Prometheus active targets were `up`: 7 backend services, Prometheus,
  Grafana, cAdvisor, node-exporter, 4 Postgres exporters, redis-exporter, and
  RabbitMQ (`message-broker:15692`).
- Grafana API confirmed the provisioned dashboards are discoverable:
  `FoodDelivery System Overview` and `FoodDelivery Service RED`.

Phase 1 smoke commands:

```bash
for port in 5000 5001 5002 5003 5004 5005 5006; do
  curl -fsS "http://localhost:$port/health" >/dev/null
  curl -fsS "http://localhost:$port/metrics" | rg -m1 '^http_requests_total'
done

curl -fsS http://localhost:15692/metrics | rg -m1 '^# HELP rabbitmq_queue_messages_ready'
curl -fsS http://localhost:9090/-/ready
curl -fsS -u admin:admin 'http://localhost:3004/api/search?query=FoodDelivery'
curl -fsS http://localhost:9090/api/v1/targets?state=active
```

### Phase 2 status — Load-test seed (DONE 2026-06-26)

Seeded ~1000 rows per database tied to the VU identities so every VU starts with
real order history and the browse surface is large. Locked decisions: per-service
in-container seeders + deterministic UUIDs, "Proposed" shape, "Mirror lifecycle"
realism. The execution plan + the full shipped-files/verify list live in `PLAN.md`
Phase 2; the seed-directory overview is in `seed/README.md`.

Design (why it is built this way):

- The four databases are separate and are seeded by separate per-service scripts
  (`apps/<svc>/prisma/seed-loadtest.js`) running INSIDE each service container, so
  each uses that service's own generated `@prisma/client`. This SIDESTEPS the
  documented host-Prisma clobbering (see Known Gaps) entirely — no host
  `prisma generate` is run for seeding.
- Cross-database consistency (the same `orderId` / `customerId` / `restaurantId` /
  `menuItemId` in every DB) comes purely from DETERMINISTIC generation in
  `packages/loadtest-seed/src/dataset.js`: RFC-4122 UUIDv5 ids (so generated
  restaurant/menu-item ids also pass cart-service `@IsUUID()`), a seeded PRNG, and
  a fixed time anchor (`2026-06-26T00:00:00Z`, no `Date.now()`). Each seeder
  independently regenerates the identical dataset, so a re-run is idempotent.
- The generator lives under `packages/` only because every service Dockerfile does
  `COPY packages ./packages`, so it is baked into each image for free; the seeders
  `require` it by relative path and add NO dependency edge.
- The 150 generated restaurants are opt-in (a separate `seed-loadtest.js`), NOT an
  extension of `restaurant-service/prisma/seed.js` (the boot-time demo seed). So a
  normal `docker compose up` still shows only the 4 demo restaurants; the whole
  load-test dataset is opt-in via `pnpm db:seed:all`.

Load-test identity conventions:

- Customers: `lt-cust-00001 .. lt-cust-00500` (the VU `sub` values). Each has a
  `UserProfile` (`<id>@loadtest.local`) and order history. `lt-cust-00001..00020`
  carry a large history (21–50 orders each) to exercise the `GET /orders`
  pagination fix.
- Shippers: synthetic roster `lt-ship-01 .. lt-ship-08` on assigned orders.
- Generated restaurants are named `[LT] <cuisine> <place> <NN>`.
- Each seeder deletes only its own `lt-`-prefixed rows before re-inserting, so the
  committed demo data (4 demo restaurants, real Keycloak-sub orders/profiles) is
  preserved.

Seeded shape (generated rows; demo rows preserved on top): restaurant_db 150
restaurants / 988 items; order_db 1201 orders / 3039 items (COMPLETED 596,
CANCELLED 194, COOKING 147, DELIVERING 140, PENDING 124); chat_db 1624
conversations / 4012 messages; user_profile_db 500 profiles / 1201 snapshots.

Runbook (one-time rebuild bakes the seeders into the images, then seed):

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build \
  restaurant-service order-service chat-service user-profile-service
pnpm db:seed:all
```

Phase 2 verification completed 2026-06-26: `pnpm db:seed:all` ran green against
freshly built images and is idempotent (re-run produced identical counts). DB
counts matched the shape above. End-to-end through the gateway with an HS256
dev token (`sub=lt-cust-00001`, see `docs/adr/0001`): `GET /api/v1/orders?limit=5`
returned 5 orders, `?cursor=` paged the next 5 distinct orders, and
`GET /api/v1/users/me` returned the seeded profile + stats (total 35 = completed
16 + cancelled 10 + active 9), confirming order_db ↔ user_profile_db consistency.

### Phase 3 status — k6 harness (DONE 2026-06-26)

Built the Grafana k6 load-test harness in `loadtest/`. The execution plan + the
full shipped-files/verify list live in `PLAN.md` Phase 3; the runbook is in
`loadtest/README.md`.

Two decisions locked with the user this phase:

- **k6 runtime: Dockerized via `loadtest/run.sh`.** k6 is NOT installed on the
  host. `run.sh` launches `grafana/k6` in a throwaway container ON the compose
  network (`fooddeliverymicroservices_food-delivery-net`), so scripts reach the
  SUT by service DNS (`api-gateway:5000`, `prometheus:9090`, `keycloak:8080`) with
  nothing installed and no compose edit. Defaults target that mode; every URL is
  overridable via env. `K6_RW=1` adds Prometheus remote-write output
  (`-o experimental-prometheus-rw` → `http://prometheus:9090/api/v1/write`).
- **IdP micro-scenario: no-login probe.** The realm has
  `directAccessGrantsEnabled=false`, so ROPC is disabled. Instead of changing the
  realm (a security-relevant edit needing `down -v`), `scenarios/idp-token.js`
  measures IdP responsiveness via discovery + JWKS (must 200) and the token
  endpoint (EXPECTED 4xx; assert it responds and time it).

How the harness authenticates: `loadtest/lib/auth.js` mints HS256 dev tokens IN
k6 (`k6/crypto` HMAC + `k6/encoding` base64url), one unique `sub` per VU
(`lt-cust-${VU padded}`, matching the Phase 2 seed), accepted by the gateway's
`verifyDevToken` path (`docs/adr/0001`). The headline async metric `async_lag`
(checkout → order visible on `GET /orders`) is measured by polling in
`pollOrderByCartId`. Every request carries a stable `name` tag so k6 + Prometheus
group per-endpoint and the SLO thresholds bind.

Harness defect found + fixed during verify: the customer journey leaves a
non-checked-out cart on most add iterations; the Cart's single-restaurant rule
then 4xx'd the next iteration's add from a different restaurant (a self-inflicted
~1.5% error rate that would breach the `<1%` SLO). Fixed with `clearCart()` at the
start of each add (fresh session; harmless 204 on an empty cart).

Phase 3 verification completed 2026-06-26 (stack + overlay up and seeded): 1-VU
`checkout-stress` was 100% checks / 0% failures with 15 checkouts → 15 orders and
`async_lag` p95 512ms; the journey at 5 VUs was 208/208 checks / 0% failures after
the `clearCart` fix (async_lag p95 982ms); browse-read, order-history (cursor
paging), idp-token (discovery/JWKS 200, token 4xx-responds), and soak (journey
reuse) all green; `run-staged.js` / `run-breakpoint.js` parse and resolve their
scenarios/thresholds via `k6 inspect`. Tokens accepted by the gateway. Next:
Phase 4 (run the staged + breakpoint loads with the stack recording).

Load-test main-run note: to also drive the `payment_completed` queue, set
`PAYMENT_FAKE_MODE=true` on payment-service and run with `PAYMENT_MODE=vnpay|mixed`
(default `cod` reaches COOKING with no payment step, so it works with fake mode
OFF). Restore `PAYMENT_FAKE_MODE` OFF afterwards (safe default, `docs/adr/0002`).

### Phase 4 status — Run (DONE 2026-06-26)

Ran the canonical staged + breakpoint loads with the observability stack recording
(`K6_RW=1`), plus three isolated knob before/after experiments. All raw data and
the collection tooling are in `loadtest/results/phase4/` (see its `README.md`),
which is the self-contained source for the Phase 5 `EVALUATION_REPORT.md`. The
execution record + file list live in `PLAN.md` Phase 4.

Decisions taken with the user this phase: main staged run in `PAYMENT_MODE=mixed`
with `PAYMENT_FAKE_MODE=true` (then restored OFF); 4-min holds (locked); soak
skipped; horizontal-scaling ×2 NOT run (it becomes a Phase 5 recommendation).

What was measured:

- **Staged** (100/200/500, 4-min holds, mixed): all latency SLOs passed
  (read p95 <200ms, checkout p95 182ms, async_lag p95 547ms). `http_req_failed`
  15.7% overall — entirely the 500 level. 100→200 doubles served RPS (160→320) at
  flat latency, 0% errors. At 500: ~29% errors, served RPS 683.
- **Breakpoint:** aborted at **435 VUs / 5.12%**; knee (err>5%) ~380 VUs / ~540 RPS;
  clean to ~320 VUs.
- **Knobs:** `RABBITMQ_PREFETCH` 16→1 (async_lag median 35→567ms, cart_checkout_queue
  0→18 ready), `OUTBOX_POLL_INTERVAL_MS` 500→2000 (order→user_profile relay_lag
  median 430→1506ms, p95 541→3253ms), `DB_CONNECTION_LIMIT` 20→5 (GET /orders RED
  p95 49→84ms). All restored to tuned defaults afterwards.

Findings (full analysis is Phase 5):

1. **Bottleneck = the single-process api-gateway (edge proxy).** At the knee the
   gateway pegs ~1 core (118–127% CPU) while downstream RED error rate stays 0% and
   Postgres is light; the client failures are **status-0 connection drops**, not
   5xx — requests fail at the edge, not in the services/DB.
2. **The async stack is NOT a bottleneck:** business queues stay empty (ready peak 0)
   at every level and `async_lag` p95 holds ~520–560ms up to the knee — the Phase 0
   tuned async defaults (`PREFETCH=16`, `OUTBOX=500`) absorb the load.
3. **Secondary DB pressure:** `restaurant_db` pool peaked at 22 ≈ cap 20 under the
   browse-heavy 500-VU load (restaurant-service is the busiest downstream).

Important caveats (carry into the report): the k6 load generator is **co-located**
on the same 16-core / 7.6 GiB WSL2 host and consumes ~7–12 cores at 500 VUs, so the
~380-VU knee is partly a co-location artifact — a dedicated load-gen host would push
it higher (served-request latencies and the relative knob before/afters are
unaffected). On this host **cAdvisor** can't map per-container cgroups and the
**rabbitmq prometheus plugin** is in aggregated mode (no per-queue labels), so
per-container CPU/mem came from `docker stats` and per-queue depth from the rabbitmq
management API (both via `loadtest/results/phase4/sample.sh`). Memory was never the
limit (≥2.8 GiB free throughout).

### Phase 5 status — Analysis & report (DONE 2026-06-26)

Phase 5 delivered `EVALUATION_REPORT.md` at the repo root, written in Vietnamese
from the completed Phase 4 dataset in `loadtest/results/phase4/`. No new load
tests were run for Phase 5; it is an analysis/reporting pass over the staged,
breakpoint, and knob before/after data.

Report contents:

- Baseline SUT definition: dockerized backend through `api-gateway`; host-run
  Vite frontends and real VNPay are explicitly out of scope; README architecture
  diagram reused.
- Phase 0 tuned defaults in force: `RABBITMQ_PREFETCH=16`,
  `OUTBOX_POLL_INTERVAL_MS=500`, `DB_CONNECTION_LIMIT=20`,
  `ORDERS_PAGE_DEFAULT/MAX=20/100`, and `PAYMENT_FAKE_MODE=false` by default.
- Phase 2 seed shape and the two load-test bypass ADRs:
  `docs/adr/0001-loadtest-auth-via-self-signed-dev-tokens.md` and
  `docs/adr/0002-payment-fake-mode-for-load-testing.md`, including their security
  caveats.
- Phase 1 → Phase 5 narrative, staged/breakpoint/knob tables, SLO pass/fail,
  bottleneck analysis, environment caveats, and copy-pasteable reproduction
  runbook.

Headline conclusion: the current bottleneck is the single-process `api-gateway`
edge proxy, not RabbitMQ/async consumers or Postgres. Capacity is clean to ~200 VUs
and roughly clean to ~320 VUs in the breakpoint run; knee is ~380–435 VUs /
~540 RPS on the co-located 16-core / 7.6 GiB WSL2 host. The async path is healthy
(`async_lag` p95 ~520–560ms, business queues ready peak 0). `restaurant_db` pool
pressure is secondary under browse-heavy load.

Recommendations captured in the report: scale `api-gateway` first; rerun with a
dedicated load-generator host; monitor/tune `restaurant-service` and
`restaurant_db` after the edge bottleneck is removed; keep the tuned async knobs;
run the deferred `order-service x2` horizontal-scaling experiment only after the
gateway no longer masks downstream limits.
