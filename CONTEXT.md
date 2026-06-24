# CONTEXT - FoodDelivery.Microservices

Last updated: 2026-06-23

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

| Area | Current decision |
| --- | --- |
| Runtime | Node.js >= 22 |
| Package manager | pnpm 10.33.2 via Corepack |
| Monorepo | Turborepo + pnpm workspaces |
| Backend framework | NestJS |
| Architecture | DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture |
| Database | PostgreSQL + Prisma for restaurant and order services |
| Cache | Redis for cart service |
| Messaging | RabbitMQ via `@nestjs/microservices` + `amqplib` |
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
| `restaurant-db` | 5431 -> 5432 | Dockerized | PostgreSQL database `restaurant_db` |
| `order-db` | 5532 -> 5432 | Dockerized | PostgreSQL database `order_db` |
| `cart-redis` | 6380 -> 6379 | Dockerized | Redis cart store |
| `message-broker` | 5673 -> 5672, 15673 -> 15672 | Dockerized | RabbitMQ AMQP and management UI |

Dev credentials:

- PostgreSQL: `food_delivery_user` / `SecurePassword123`
- RabbitMQ Management UI: `http://localhost:15673`, `guest` / `guest`
- Compose gateway JWT secret: `dev-only-secret-change-me-2026`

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
```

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
2. Keep JWT secret as `dev-only-secret-change-me-2026` unless gateway
   `JWT_SECRET` was changed.

The frontend signs local HS256 JWTs in the browser because there is no real auth
service yet. The gateway CORS allow-list includes `http://localhost:3000`,
`:3001`, `:3002`, and `:3003`.

Stop or reset:

```bash
docker compose down
docker compose down -v
```

`docker compose down -v` wipes local Postgres, Redis, and RabbitMQ volumes.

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

There is no committed seed script yet. If volumes are empty, the frontend still
connects to the API, but restaurant data may be empty until you create data.

Quick seed through `restaurant-service`:

```bash
restaurant_id=$(curl -s -X POST http://localhost:5001/api/v1/restaurants \
  -H 'Content-Type: application/json' \
  -d '{"name":"Pho Local API","address":"12 Ly Quoc Su, Ha Noi","phone":"024 0000 0000"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")

menu_id=$(curl -s -X POST "http://localhost:5001/api/v1/restaurants/$restaurant_id/menus" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Menu chinh"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")

curl -X POST "http://localhost:5001/api/v1/restaurants/$restaurant_id/menus/$menu_id/items" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Pho bo tai","description":"Mon seed API de demo gio hang va checkout","priceMinor":55000,"isAvailable":true}'
```

Check through the gateway:

```bash
curl http://localhost:5000/api/v1/restaurants
```

## Connection Rules

Inside Docker, do not connect to backing services with `localhost`. Use Docker
service names and container ports:

- `restaurant-db:5432`
- `order-db:5432`
- `cart-redis:6379`
- `message-broker:5672`
- `restaurant-service:5001`
- `cart-service:5002`
- `order-service:5003`
- `payment-service:5004`

When running an app on the host with `pnpm dev`, use host ports instead:

- `localhost:5431` for restaurant Postgres
- `localhost:5532` for order Postgres
- `localhost:6380` for Redis
- `localhost:5673` for RabbitMQ
- `localhost:5001`, `localhost:5002`, `localhost:5003` for services
- `localhost:5004` for payment-service

The committed `.env.example` files document local API settings. Compose injects
Docker-mode environment variables directly and does not rely on local `.env`
files.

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
  `x-user-id`, `x-user-email`, and `x-user-roles` from a verified HS256 JWT.
- Public routes: `GET /api/v1/restaurants/**`.
- Protected routes: all cart routes, all order routes, and restaurant writes.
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
- `MenuItemUpdatedEvent` contract exists but publishing is still deferred.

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
- Remaining reliability hardening: publisher confirms or transactional outbox,
  plus a stable idempotency key or atomic cart consume for double-checkout cases.

### Order Service

- NestJS hybrid app on port 5003: HTTP API plus RabbitMQ consumer.
- Consumes `CartCheckoutEvent` from `cart_checkout_queue` with manual ACK.
- Creates orders idempotently using both `ProcessedEvent(eventId)` and unique
  `Order.cartId` in one Prisma transaction.
- Payment branch:
  - `COD`: order is created and immediately advanced from `PENDING` to
    `COOKING`.
  - `VNPAY`: order-service calls payment-service internally to create a VNPay
    sandbox payment URL, stores it on the order, and keeps the order `PENDING`.
- Consumes `PaymentCompletedEvent` from `payment_completed_queue`; when amount
  matches the order total, a pending VNPay order moves to `COOKING`.
- `Order` aggregate owns status transitions and recomputes total money from
  order lines.
- Customer query endpoints are owner-scoped by `x-user-id`; other users see 404.
- Restaurant and shipper boards now use backend order routes:
  - `GET /api/v1/orders/restaurant/:restaurantId` for restaurant/admin users.
  - `GET /api/v1/orders/deliveries/active` for shipper/admin users.
  - `PATCH /api/v1/orders/:id/assignment` for shipper/admin users to claim a
    `COOKING` order, set `assignedShipperId/assignedShipperName`, and advance it
    to `DELIVERING`.
- Status flow: `PENDING -> COOKING -> DELIVERING -> COMPLETED`, and
  `CANCELLED` from non-terminal states.
- `PATCH /api/v1/orders/:id/status` still uses the domain state machine.
  Customers remain owner-scoped; operational roles (`admin`, `restaurant`,
  `shipper`) can update cross-role board orders. This is coarse role handling,
  not full restaurant ownership/shipper assignment authorization.
- `OrderCreatedEvent` contract exists but publishing is deferred.
- Order rows include nullable `assignedShipperId` and `assignedShipperName`.
  There is still no user/profile service or restaurant lookup enrichment in
  order-service, so cross-role board display names currently fall back to short
  labels derived from IDs.
- Remaining hardening: dead-letter queue, retry backoff, and full role/resource
  authorization for status updates.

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

## Frontend Decisions

- App is `@food-delivery/web` at `apps/web`. It is one Vite/React codebase with
  four app flavors selected by `VITE_APP_KIND`.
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
  reviews and some cross-role realtime flows. Reviews were explicitly skipped in
  the 2026-06-23 backend-route completion pass.
- Restaurant-wide incoming order boards, shipper delivery boards, shipper
  assignment, cross-role status updates, and menu item availability toggles now
  call backend routes through the gateway.
- Realtime is currently simulated/polled. Real WebSocket/SSE is planned.
- The system app visualizes HTTP hops and event flow. Role-specific apps no
  longer expose the system dock/sidebar route.

## Dockerization Decision

The full backend runs in Docker. This is the supported local backend mode.

Reason: restaurant-service and order-service both use Prisma in a pnpm
monorepo. On host, `@prisma/client` generation can clobber the other service's
client. On Windows, the query engine DLL can also be locked by a running
service. Docker gives each service its own generated client and engine.

The Prisma-backed service Dockerfiles keep an intact workspace stage so Prisma's
generated `.prisma/client`, native engine, and CLI are present. Images are larger
than ideal, but reliable for local work. Slimmer images are a later task.

## Known Gaps

- No real auth-service, user database, signup, password validation, refresh
  tokens, or production identity provider.
- Backend authorization is still coarse: JWT roles gate the new board/assignment
  routes, but there is no persisted restaurant ownership or shipper roster.
- Reviews and realtime are still simulated in the frontend apps.
- Cross-role order board names are fallback labels from IDs until a profile/user
  source or restaurant-name enrichment exists.
- `apps/web` frontend apps are not dockerized yet.
- No committed seed script.
- ESLint/Prettier are not configured; `lint` currently means TypeScript
  type-checking for most workspaces.
- No automated test suite is committed yet.
- RabbitMQ publishing still lacks publisher confirms or transactional outbox.
- No DLQ/backoff strategy for sustained consumer failures.
- Host-mode Prisma remains fragile until each service uses a separate Prisma
  generated client output directory.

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

When checking individual Prisma-backed services on the host, run restaurant and
order service lint/build commands sequentially. Running their `prisma generate`
steps in parallel can clobber the shared host `@prisma/client`.

Expected health endpoints:

- `GET http://localhost:5000/health`
- `GET http://localhost:5001/health`
- `GET http://localhost:5002/health`
- `GET http://localhost:5003/health`

## Troubleshooting

- Port already allocated: change the host-side port in `docker-compose.yml` and
  update any host-mode connection strings. Do not change container-internal ports
  unless service env is also updated.
- Container cannot reach a dependency: check that the URL uses Docker service
  names, not `localhost`.
- Protected requests return 401: the in-app JWT secret must match gateway
  `JWT_SECRET`. For compose, use `dev-only-secret-change-me-2026`.
- Frontend CORS error: the app origin must be in gateway `CORS_ORIGINS`.
  Compose allows `http://localhost:3000`, `:3001`, `:3002`, and `:3003`.
- Host-run service binds the wrong port: an ambient shell `PORT` can override
  `.env`. Unset it or set the intended port explicitly.
- Host-run Prisma loads the wrong models: regenerate the target service client
  immediately before running that service. Prefer Docker for the full backend.
  Root `pnpm build` and `pnpm lint` are intentionally serialized so restaurant
  and order Prisma generation do not clobber each other during local checks.
