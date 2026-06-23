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

For Live mode in any frontend app:

1. Open Settings.
2. Set data source to `Live`.
3. Keep Gateway URL as `http://localhost:5000`.
4. Set JWT secret to `dev-only-secret-change-me-2026`.

The frontend signs local HS256 demo JWTs in the browser because there is no real
auth service yet. The gateway CORS allow-list includes `http://localhost:3000`,
`:3001`, `:3002`, and `:3003`.

Stop or reset:

```bash
docker compose down
docker compose down -v
```

`docker compose down -v` wipes local Postgres, Redis, and RabbitMQ volumes.

## Fresh Database Seed

There is no committed seed script yet. If volumes are empty, Live mode can still
run, but restaurant data may be empty until you create data.

Quick seed through `restaurant-service`:

```bash
restaurant_id=$(curl -s -X POST http://localhost:5001/api/v1/restaurants \
  -H 'Content-Type: application/json' \
  -d '{"name":"Pho Demo Live","address":"12 Ly Quoc Su, Ha Noi","phone":"024 0000 0000"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")

menu_id=$(curl -s -X POST "http://localhost:5001/api/v1/restaurants/$restaurant_id/menus" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Menu chinh"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")

curl -X POST "http://localhost:5001/api/v1/restaurants/$restaurant_id/menus/$menu_id/items" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Pho bo tai","description":"Mon seed Live de demo gio hang va checkout","priceMinor":55000,"isAvailable":true}'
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

When running an app on the host with `pnpm dev`, use host ports instead:

- `localhost:5431` for restaurant Postgres
- `localhost:5532` for order Postgres
- `localhost:6380` for Redis
- `localhost:5673` for RabbitMQ
- `localhost:5001`, `localhost:5002`, `localhost:5003` for services

The committed `.env.example` files document both modes. Compose injects Docker
mode environment variables directly and does not rely on local `.env` files.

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
- Checkout emits `CartCheckoutEvent` to `cart_checkout_queue`, then clears the
  cart best-effort.
- Redis and RabbitMQ failures are surfaced as clean 503 responses where possible;
  `/health` does not depend on Redis.
- Remaining reliability hardening: publisher confirms or transactional outbox,
  plus a stable idempotency key or atomic cart consume for double-checkout cases.

### Order Service

- NestJS hybrid app on port 5003: HTTP API plus RabbitMQ consumer.
- Consumes `CartCheckoutEvent` from `cart_checkout_queue` with manual ACK.
- Creates orders idempotently using both `ProcessedEvent(eventId)` and unique
  `Order.cartId` in one Prisma transaction.
- `Order` aggregate owns status transitions and recomputes total money from
  order lines.
- Query endpoints are owner-scoped by `x-user-id`; other users see 404.
- Status flow: `PENDING -> COOKING -> DELIVERING -> COMPLETED`, and
  `CANCELLED` from non-terminal states.
- `OrderCreatedEvent` contract exists but publishing is deferred.
- Remaining hardening: dead-letter queue, retry backoff, and role-based
  authorization for status updates.

## Frontend Decisions

- App is `@food-delivery/web` at `apps/web`. It is one Vite/React codebase with
  four app flavors selected by `VITE_APP_KIND`.
- `system` runs on port 3000. It keeps login, only permits the `admin` role, and
  routes to `/system` by default. It has two main screens:
  - Admin Dashboard (`/admin`) for managing demo users, restaurants, and shippers.
  - System Dashboard (`/system`) for app/API, infrastructure, database metrics,
    service topology, and request/event inspection.
- `customer` runs on port 3001 and exposes only customer routes.
- `restaurant` runs on port 3002 and exposes only restaurant routes.
- `shipper` runs on port 3003 and exposes only shipper routes.
- Demo mode uses a browser-side mock backend that simulates service hops,
  RabbitMQ, Redis, Postgres, idempotency, and role workflows.
- Live mode calls the real gateway for implemented backend endpoints.
- Even in Live mode, features with no backend endpoint still use the mock layer:
  shipper board, restaurant-wide incoming order board, reviews, toggle
  availability, and some cross-role realtime flows.
- Realtime is currently simulated/polled. Real WebSocket/SSE is planned.
- The system app visualizes HTTP hops and event flow. Role-specific apps no
  longer expose the system dock/sidebar route.

## Dockerization Decision

The full backend runs in Docker. This is the supported local backend mode.

Reason: restaurant-service and order-service both use Prisma in a pnpm
monorepo. On host, `@prisma/client` generation can clobber the other service's
client. On Windows, the query engine DLL can also be locked by a running
service. Docker gives each service its own generated client and engine.

The three Prisma/service Dockerfiles keep an intact workspace stage so Prisma's
generated `.prisma/client`, native engine, and CLI are present. Images are larger
than ideal, but reliable for local work. Slimmer images are a later task.

## Known Gaps

- No real auth-service, user database, signup, password validation, refresh
  tokens, or production identity provider.
- Backend status updates are not role-gated yet.
- Shipper workflow, reviews, restaurant order board, and realtime are simulated
  in the frontend apps.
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
- Web Live mode returns 401: the in-app JWT secret must match gateway
  `JWT_SECRET`. For compose, use `dev-only-secret-change-me-2026`.
- Web Live mode CORS error: the app origin must be in gateway `CORS_ORIGINS`.
  Compose allows `http://localhost:3000`, `:3001`, `:3002`, and `:3003`.
- Host-run service binds the wrong port: an ambient shell `PORT` can override
  `.env`. Unset it or set the intended port explicitly.
- Host-run Prisma loads the wrong models: regenerate the target service client
  immediately before running that service. Prefer Docker for the full backend.
  Root `pnpm build` and `pnpm lint` are intentionally serialized so restaurant
  and order Prisma generation do not clobber each other during local checks.
