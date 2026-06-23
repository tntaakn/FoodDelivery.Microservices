# CONTEXT — Food Delivery Microservices

> Local session-context file. **Git-ignored on purpose** (see `.gitignore`). Keep it
> updated as the source of truth for "where are we" between working sessions.

---

## ⛔ Working agreement (READ FIRST)

- **DO NOT auto-commit or auto-push.** The agent/assistant must **never** run
  `git add` / `git commit` / `git push` (or any history-rewriting command) on its
  own. Only the human runs git, or the agent runs it **after an explicit request**
  for that specific commit.
- Treat `.env` files as secrets — never paste their contents into commits, PRs, or
  chat logs. Only `.env.example` is committed.

---

## Project at a glance

A Food Delivery platform built as **microservices** on a **Turborepo monorepo**.

| Concern            | Choice                                                            |
| ------------------ | ----------------------------------------------------------------- |
| Language           | TypeScript on Node.js (≥ 22)                                      |
| API framework      | NestJS                                                            |
| Architecture       | DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture (VSA)   |
| Messaging          | RabbitMQ via `@nestjs/microservices` + `amqplib`                  |
| Relational store   | PostgreSQL + Prisma ORM (Repository Pattern)                      |
| Cache / cart       | Redis via `ioredis`                                               |
| Monorepo tooling   | Turborepo + **pnpm workspaces**                                   |
| Local infra        | Docker Desktop (`docker compose`)                                 |

### Services & ports

| Service              | App port | Role                                                        |
| -------------------- | -------- | ----------------------------------------------------------- |
| `api-gateway`        | 5000     | Trạm gác — CORS edge, JWT verify, routes to downstream (**BUILT**) |
| `restaurant-service` | 5001     | Restaurant / Menu / MenuItem (DDD + CQRS + VSA) (**BUILT**) |
| `cart-service`       | 5002     | Redis-backed cart; checkout emits `CartCheckoutEvent` (DDD + CQRS + VSA) (**BUILT**) |
| `order-service`      | 5003     | Order / OrderItem; consumes `CartCheckoutEvent` (idempotent) + status state machine (DDD + CQRS + VSA) (**BUILT**) |
| `web` (FoodFlow)     | 3000     | Demo UI — Vite+React+TS+Tailwind; 3 vai trò + bảng trực quan hóa hệ thống; hybrid Live(gateway)/Demo(mock) (**BUILT**) |

### Backing services (`docker-compose.yml`)

| Container (service name) | Image                        | Host → Container | Notes                              |
| ------------------------ | ---------------------------- | ---------------- | ---------------------------------- |
| `restaurant-db`          | `postgres:15-alpine`         | `5431 → 5432`    | DB `restaurant_db`                 |
| `order-db`               | `postgres:15-alpine`         | `5532 → 5432`    | DB `order_db`                      |
| `cart-redis`             | `redis:7-alpine`             | `6380 → 6379`    | cart store                         |
| `message-broker`         | `rabbitmq:3-management-alpine` | `5673` + `15673` | AMQP + Management UI               |

- Postgres creds (dev only): `food_delivery_user` / `SecurePassword123`
- RabbitMQ creds (dev only): `guest` / `guest`
- All share the `food-delivery-net` **bridge** network.
- RabbitMQ management UI: <http://localhost:15673> (guest / guest)

---

## ⚠️ Connection rules (the classic Docker gotcha)

Inside a container, `localhost` means **the container itself** — not the host and not
another container. Docker's embedded DNS resolves **service names** to container IPs on
the shared network. So there are two connection modes:

- **Mode B — everything in Docker** (what `docker-compose.yml` + the committed `.env`
  files assume): connect using the **service name** and the **container port**.
  - `restaurant-db:5432`, `order-db:5432`, `cart-redis:6379`, `message-broker:5672`

- **Mode A — apps on the HOST, only backing services in Docker** (typical for
  `pnpm dev` right now, since the NestJS apps are not yet dockerized): connect using
  `localhost` + the **host-mapped** port.
  - `localhost:5431` (restaurant-db), `localhost:5532` (order-db),
    `localhost:6380` (redis), `localhost:5673` (rabbitmq)

Each `.env`/`.env.example` documents the host alternative inline. If you run apps with
`pnpm dev` today, switch the hostnames in the active `.env` files to `localhost:<mapped>`.

---

## How to run (Phase 1)

```bash
# 1) Start backing services
pnpm docker:up          # docker compose up -d
pnpm docker:ps          # check health
pnpm docker:logs        # tail logs

# 2) Stop / reset
pnpm docker:down        # stop (keeps volumes/data)
pnpm docker:reset       # stop + delete volumes (wipes all DB/cart data)

# 3) Per-service env (each app keeps its own .env)
cp apps/api-gateway/.env.example       apps/api-gateway/.env
cp apps/restaurant-service/.env.example apps/restaurant-service/.env
cp apps/cart-service/.env.example       apps/cart-service/.env
cp apps/order-service/.env.example      apps/order-service/.env
```

> `pnpm install` at the repo root (now generates `pnpm-lock.yaml` — the gateway
> declares real deps; the three services are still minimal stubs).

---

## How to run (API Gateway — the "Giai đoạn 2" work)

The gateway is a **NestJS** app on port **5000**, the single browser-facing edge:
CORS + JWT verification + HTTP-proxy routing to the downstream services.

```bash
pnpm install                                     # installs gateway deps + lockfile
cp apps/api-gateway/.env.example apps/api-gateway/.env

pnpm --filter @food-delivery/api-gateway dev     # nest start --watch
pnpm --filter @food-delivery/api-gateway build   # nest build -> dist/main.js
```

Quick checks (no downstream service needed):

- `GET http://localhost:5000/health` → `{"status":"ok","service":"api-gateway"}`
- `GET /api/v1/restaurants/**` is **public**; all `cart`/`orders` + restaurant
  **writes** (POST/PUT/PATCH/DELETE) require `Authorization: Bearer <JWT>`.
- **No token issuer exists yet** — for local testing, sign an HS256 token with
  `JWT_SECRET` (a non-empty `sub` claim is required).
- On the HOST, switch the `*_SERVICE_URL` in `.env` from in-Docker names to
  `localhost:5001/5002/5003`.

Docker (verified: image builds, boots, serves `/health`, ~58 MB):

```bash
docker build -f apps/api-gateway/Dockerfile -t food-delivery/api-gateway .
```

---

## How to run (restaurant-service — the "Giai đoạn 3" work)

A **NestJS** app on port **5001** implementing the Restaurant bounded context with
**DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture**. HTTP + DB only this
phase (RabbitMQ publishing of `MenuItemUpdatedEvent` is deliberately deferred).

```bash
pnpm install                                                  # installs deps + Prisma 6

# Prisma client + migration. Migrate runs on the HOST, so point at localhost:5431
# (the .env ships Docker-mode `restaurant-db:5432`; override for host commands):
pnpm --filter @food-delivery/restaurant-service exec prisma generate
DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5431/restaurant_db?schema=public" \
  pnpm --filter @food-delivery/restaurant-service exec prisma migrate dev

pnpm --filter @food-delivery/restaurant-service build         # prisma generate && nest build
pnpm --filter @food-delivery/restaurant-service dev           # nest start --watch
```

> PowerShell equivalent for the host override: `$env:DATABASE_URL="...localhost:5431..."; pnpm --filter @food-delivery/restaurant-service exec prisma migrate dev`. The initial migration `prisma/migrations/<ts>_init` is already created & applied.

Routes (all under `/api/v1/restaurants` so the gateway's `restaurants/**` proxy reaches them):

| Method + path | Slice | Side |
| ------------- | ----- | ---- |
| `POST   /api/v1/restaurants` | create-restaurant | Command |
| `GET    /api/v1/restaurants` | get-restaurants | Query (Prisma direct) |
| `POST   /api/v1/restaurants/:rid/menus` | create-menu | Command |
| `GET    /api/v1/restaurants/:rid/menus` | get-menus | Query (Prisma direct) |
| `POST   /api/v1/restaurants/:rid/menus/:mid/items` | create-menu-item | Command |
| `PATCH  /api/v1/restaurants/:rid/menus/:mid/items/:iid/price` | update-menu-price | Command |
| `GET    /health` | — | excluded from the `api/v1` prefix; for probes |

Layering: `src/domain/*` (pure, rich entities — no Prisma/Nest imports) →
`src/infrastructure/*` (Data Mappers + Prisma repositories + `PrismaService`) →
`src/features/*` (one folder per slice: command/query + dto + handler + controller).
Write path: Controller → Command → `CommandBus` → Handler → domain entity →
repository (mapper → Prisma). Read path **bypasses** domain/repo: query handlers
inject `PrismaService` and `select` only needed columns (Bước 3.5).

Verified this session: build + strict `tsc --noEmit` + `prisma migrate` + a full
runtime smoke test (CRUD across all slices, UTF-8 round-trip, and 400/404/409
negative cases including the parent-path-hierarchy 404s) all pass.

> **Lưu ý chi tiết** (DDD/CQRS, định tuyến, Data Mapper, Prisma, test trên Windows) ở
> **`NOTE.md` → mục "Restaurant Service (Giai đoạn 3)"**. Hai gotcha hay vấp:
> (1) **pnpm bỏ qua build-script của Prisma** — cảnh báo *"Ignored build scripts"* là bình
> thường; `prisma generate` vẫn chạy (tự tải engine). (2) **Migrate/chạy trên host** phải
> override `DATABASE_URL` về `localhost:5431` (vì `.env` đang ở chế độ Docker `restaurant-db:5432`).

---

## How to run (cart-service — the "Giai đoạn 4" work)

A **NestJS** app on port **5002** implementing the Cart bounded context with
**DDD + CQRS + VSA**. The cart lives in **Redis** (no SQL DB). On add-item it makes one
**east-west HTTP call** to restaurant-service to resolve the authoritative item price/name
(it never trusts client-supplied money). Checkout publishes a `CartCheckoutEvent` to **RabbitMQ**.

```bash
pnpm install                                          # installs ioredis, amqplib, @nestjs/microservices
cp apps/cart-service/.env.example apps/cart-service/.env

pnpm --filter @food-delivery/cart-service build       # nest build -> dist/main.js
pnpm --filter @food-delivery/cart-service dev         # nest start --watch
```

> On the HOST, override the in-Docker hostnames: `REDIS_HOST=localhost`, `REDIS_PORT=6380`,
> `RABBITMQ_URL=amqp://guest:guest@localhost:5673`, `RESTAURANT_SERVICE_URL=http://localhost:5001`.
> cart-service needs **restaurant-service running** to ADD items (it fetches the real price there);
> Redis + RabbitMQ to read/write/checkout. It still **boots** if any are down (see anti-crash).

Routes (all under `/api/v1/cart`; the gateway protects ALL cart routes with JWT and injects `x-user-id`):

| Method + path | Slice | Side |
| ------------- | ----- | ---- |
| `GET    /api/v1/cart` | get-cart | Query (Redis) |
| `POST   /api/v1/cart/items` | add-item-to-cart | Command |
| `DELETE /api/v1/cart/items/:menuItemId` | remove-cart-item | Command |
| `DELETE /api/v1/cart` | clear-cart | Command |
| `POST   /api/v1/cart/checkout` | checkout-cart | Command → emits `CartCheckoutEvent` (202) |
| `GET    /health` | — | excluded from the `api/v1` prefix; never touches Redis |

Identity: `customerId` and the Redis key come ONLY from the `x-user-id` header (gateway-injected
from a verified JWT) via the `@CurrentUserId()` decorator — never the body. Missing header → **401**.
Key `food_delivery:cart:{userId}`, value = `JSON.stringify(snapshot)`, written with **SETEX (24h TTL,
sliding)**. Layering mirrors restaurant-service: `domain/*` (pure `Cart` aggregate + `CartItem` VO +
`CartRepository`/`RestaurantCatalogPort` abstract ports) → `infrastructure/*` (Redis adapter, HTTP
catalog client, RMQ publisher) → `features/cart/*` (one folder per slice).

Verified this session: build + strict `tsc --noEmit` + a full runtime **E2E smoke test** against real
Redis + RabbitMQ + restaurant-service — add (authoritative price from restaurant-service), quantity
merge + server-recomputed total, single-restaurant **400**, unavailable **409**, not-found **404**, qty
validation, remove/clear, checkout **202** with the `CartCheckoutEvent` landing in the durable
`cart_checkout_queue` (exact contract shape, `customerId` from the header), cart cleared after checkout.
Plus an **anti-crash** run against DEAD Redis+RabbitMQ: the app still boots, `/health` → 200, a cart op
→ a clean **503**, and the process survives (no crash).

---

## How to run (order-service — the "Giai đoạn 5" work)

A **NestJS HYBRID app** on port **5003**: an HTTP server (the gateway proxies `api/v1/orders/**`
here; `/health` for probes) **and** a RabbitMQ **consumer** of `CartCheckoutEvent`. DDD + CQRS + VSA,
mirroring restaurant-service. Postgres (`order_db`) via Prisma; **no Redis**.

```bash
pnpm install                                                  # adds @prisma/client, @nestjs/microservices, amqplib

# Prisma client + migration. Migrate runs on the HOST → point at localhost:5532
# (the .env ships Docker-mode `order-db:5432`; override for host commands):
pnpm --filter @food-delivery/order-service exec prisma generate
DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5532/order_db?schema=public" \
  pnpm --filter @food-delivery/order-service exec prisma migrate dev   # initial migration already created & applied

pnpm --filter @food-delivery/order-service build              # prisma generate && nest build
pnpm --filter @food-delivery/order-service dev                # nest start --watch
```

> On the HOST, override the in-Docker hostnames: `DATABASE_URL=...@localhost:5532/...`,
> `RABBITMQ_URL=amqp://guest:guest@localhost:5673`. order-service needs **Postgres + RabbitMQ**;
> it does NOT call cart/restaurant directly — the `CartCheckoutEvent` is the only coupling.

**The checkout flow (Bước 5):** cart-service publishes `CartCheckoutEvent` to `cart_checkout_queue`
(durable + persistent). order-service consumes it with **manual ACK (`noAck: false`)** and creates a
PENDING `Order` (+ `OrderItem`s) — **idempotently**, so a broker redelivery never makes a duplicate.

**Idempotency = two guards in ONE DB transaction** (`PrismaOrderRepository.createForEvent`):

1. a `ProcessedEvent(eventId)` ledger row (PK) — a redelivery of the **same message** collides here;
2. `Order.cartId` is **UNIQUE** — a re-publish for the **same cart** (a new `eventId`) collides here.

Either collision is a `P2002` → the whole transaction rolls back → no duplicate order. A fast-path
`hasProcessedEvent(eventId)` check skips known dups before opening a transaction; the unique
constraints make the check-then-insert **race-proof** (no lock needed). Total is **server-recomputed**
from the lines (never trusts the event's number) and bounded to fit the 32-bit `Int` money columns.

**ACK / NACK policy** (`process-checkout.controller.ts`): success or idempotent-skip ⇒ **ack**; a
*recoverable* infra fault (Prisma connection/timeout codes `P1001/P1002/P1008/P1017/P2024`, or
`PrismaClientInitializationError`/`RustPanicError`) ⇒ **nack + requeue**; **everything else** (broken
invariant, malformed payload, deterministic DB rejection) is a **poison message** ⇒ **ack (drop)** so it
can't loop forever / head-of-line-block the queue (`prefetchCount=1`). DLQ + backoff = future hardening.

Routes (all under `/api/v1/orders`; the gateway protects ALL order routes with JWT and injects `x-user-id`):

| Method + path | Slice | Side |
| ------------- | ----- | ---- |
| (RMQ `cart.checkout`) | process-checkout | Consumer → creates `Order` (PENDING), idempotent |
| `GET    /api/v1/orders` | get-orders | Query (Prisma direct) — caller's own orders only |
| `GET    /api/v1/orders/:id` | get-order | Query — owner-scoped (404 if not owned, no IDOR leak) |
| `PATCH  /api/v1/orders/:id/status` | update-status | Command → lifecycle state machine |
| `GET    /health` | — | excluded from the `api/v1` prefix; never touches Postgres |

State machine: `PENDING → COOKING → DELIVERING → COMPLETED`, `CANCELLED` from any non-terminal,
`COMPLETED`/`CANCELLED` terminal; same-status = no-op. Illegal transition → **409**, unknown status → **400**.
`customerId` comes ONLY from the `x-user-id` header (`@CurrentUserId()`, 401 if missing) — never the body.

Verified this session: build + strict `tsc --noEmit` (all 4 services) + `prisma migrate` + a full runtime
**E2E** against real RabbitMQ + Postgres — published `CartCheckoutEvent`s in NestJS RMQ wire format
(`{pattern,data}`) and asserted in the DB: duplicate `eventId` → **1 order** (ledger fast-path), same
`cartId` + new `eventId` → **still 1 order** (cartId UNIQUE rollback), `processedEventCount = 1`,
server-recomputed total + UTF-8 round-trip; an over-large-money **poison** event → **dropped (0 orders)**
with a following valid event still processed (**queue not stalled**). HTTP slices (10 cases): owner-scoped
queries (404 for other users), the full state machine to COMPLETED, illegal → 409, invalid enum → 400,
missing `x-user-id` → 401. An adversarial multi-lens review hardened the poison-classification, money
bounds, and the persistence rehydrate path (see Decisions log).

---

## How to run (web demo — FoodFlow / "Giai đoạn 6")

A **Vite + React 19 + TypeScript + Tailwind v4** demo SPA at `apps/web`
(`@food-delivery/web`). Goal: trình diễn **toàn bộ tính năng + luồng tương tác** giữa các
service, với 3 vai trò (**khách / nhà hàng / tài xế**) và một **bảng trực quan hóa hệ
thống** highlight phản hồi giữa các service. Quyết định với user: **hybrid**, **Vite+React+TS+Tailwind**,
đủ 4 nhóm (trực quan hóa hệ thống, auth/phân quyền, shipper, tiện ích khách hàng).

```bash
pnpm install
pnpm --filter @food-delivery/web dev      # http://localhost:3000
pnpm --filter @food-delivery/web build     # tsc --noEmit && vite build  (đã verify xanh)
pnpm --filter @food-delivery/web lint       # tsc --noEmit
```

**Hai chế độ dữ liệu (đổi ở topbar hoặc Cài đặt):**

- **Demo (mặc định)** — mock backend + **event bus mô phỏng** ngay trong trình duyệt
  (đúng API contract). Không cần Docker/backend. Trình diễn được **toàn bộ luồng cross-role**
  (khách đặt → nhà hàng xác nhận `COOKING` → tài xế nhận `DELIVERING` → giao `COMPLETED`) và
  cả tính năng **chưa có ở backend** (shipper, realtime, đăng nhập). **Đây là chế độ demo luồng.**
- **Live** — gọi **api-gateway thật** (`:5000`) cho phần đã build (nhà hàng, giỏ, đơn của khách).
  Cần Docker + 4 service chạy. App **tự ký JWT HS256 trong trình duyệt** (Web Crypto) bằng secret
  nhập ở **Cài đặt** — phải **TRÙNG** `JWT_SECRET` của gateway. Vì backend **chưa có** endpoint liệt
  kê đơn theo nhà hàng/toàn cục và **chưa có** vai trò shipper, **bảng nhà hàng/tài xế + đánh giá
  LUÔN mô phỏng** (có banner nhắc trong app). Dev server chạy cổng **3000** để khớp `CORS_ORIGINS`
  mặc định của gateway → Live không cần chỉnh CORS.

**Kiến trúc** (`apps/web/src`): `lib/` (types mirror contract, money, format, jwt signer, constants, nav) ·
`data/seed.ts` · `services/` (`eventLog`, `mockBackend` = mô phỏng 4 service + RabbitMQ/Redis/PG + idempotency,
`realClient` = gọi gateway, `apiClient` = facade chọn live/mock) · `store/useStore.ts` (Zustand: settings, auth,
cart, activity log, toasts; tạo 1 `ApiClient` với runtime đọc state tươi) · `components/` (`ui/` UI kit, `layout/`
shell+sidebar+topbar, `system/` viz) · `features/` (`auth`, `customer`, `restaurant`, `shipper`, `system`).
Mọi màn hình gọi dữ liệu qua **một `ApiClient`**; mỗi thao tác (thật/mô phỏng) ghi 1 dòng vào **nhật ký hoạt
động** → bảng **Hệ thống** vẽ sơ đồ service (nhấp nháy khi phản hồi) + timeline event + request inspector,
kèm **activity dock** luôn hiển thị bên phải. Persona đăng nhập gắn sẵn id seed (vd "Nguyễn Thị Lan" =
`seed-customer-lan` có sẵn đơn; "Tài xế Hùng" = `seed-shipper-hung`; "Tài khoản Demo" = đủ 3 vai trò).

> **Lưu ý chi tiết** (cổng 3000=CORS, JWT ký ở client, hybrid live/mock, tính năng mở rộng luôn mô phỏng,
> Tailwind v4, TS `Uint8Array<ArrayBuffer>` cho Web Crypto) ở **`NOTE.md` → mục "Web demo (Giai đoạn 6)"**.

Verified phiên này: `tsc --noEmit` + `vite build` xanh (foundation rồi full app sau khi fan-out 3 feature
+ vòng review đối nghịch 3 chiều — 0 lỗi contract, đã sửa các finding nhỏ về poll/toast và per-button loading).

---

## How to run (Full Live stack — DOCKERIZED, "Giai đoạn 7")

The whole backend now runs in Docker (decided with the user on 2026-06-22). **This is
the supported way to run all 4 services at once** — see the Prisma gotcha below for why
host-mode can't run restaurant + order simultaneously on Windows.

```powershell
# 0) Docker Desktop must be running.
# 1) Build + start the FULL stack (4 backing + 4 app services), health-gated:
docker compose up -d --build          # first time (or after code changes)
docker compose up -d                  # subsequent starts (images already built)
docker compose ps                     # all 8 should be (healthy)

# 2) Web demo on the HOST (Vite dev server, not dockerized yet):
pnpm --filter @food-delivery/web dev  # http://localhost:3000

# 3) Stop / reset
docker compose down                   # stop app + backing (keeps volumes/data)
docker compose down -v                # + wipe DB/cart/broker data (pnpm docker:reset)
```

Ports (host): web **3000**, gateway **5000**, restaurant **5001**, cart **5002**, order
**5003**, restaurant-db **5431**, order-db **5532**, cart-redis **6380**, rabbitmq
**5673** + UI **15673**. The browser only ever talks to the gateway (:5000); the
5001/5002/5003 maps are for debugging.

**Compose wiring (this phase):** all 4 app services added to `docker-compose.yml` with
**Docker-mode env** (service names — `restaurant-db:5432`, `message-broker:5672`,
`restaurant-service:5001`, …) injected via the compose `environment:` block (the per-app
`.env` files are `.dockerignore`d and NOT baked into images). `depends_on:
{ condition: service_healthy }` chains the boot order (db/redis/broker → restaurant →
cart → order → gateway). Each app image declares a `/health` HEALTHCHECK. restaurant &
order run **`prisma migrate deploy` on container start** (idempotent) before booting.

**Dockerfiles:** `api-gateway` keeps its slim `pnpm deploy --prod` multi-stage (~301 MB).
The 3 service Dockerfiles were rewritten from broken templates to a **single workspace
stage** (`node:22-alpine`, `pnpm install` → `pnpm --filter <svc> build` → run from the
service dir). Reason: the templates copied only `/repo/node_modules` to a fresh runtime
stage, losing pnpm's `apps/<svc>/node_modules` symlink farm → `MODULE_NOT_FOUND`; and
`pnpm deploy` does **not** carry Prisma's generated `.prisma/client` + native engine.
Keeping the intact workspace preserves the generated client + the **alpine** query engine
(generated during `build`) + the `prisma` CLI for `migrate deploy`. Images are larger
(restaurant/order ~922 MB, cart ~529 MB) — fine for local; slimming is a future task.

**web in Live mode (the 2 manual steps):**
1. Topbar/Settings → switch data mode to **Live**.
2. Settings → set **JWT secret = `dev-only-secret-change-me-2026`** (must equal the
   gateway's `JWT_SECRET`; the in-app default `replace-with-a-long-random-secret` will
   401). Gateway URL default `http://localhost:5000` already matches.
   - Reminder: shipper/đánh giá/bảng-đơn-theo-nhà-hàng have no real endpoint → **always
     mocked**, even in Live (the app shows a banner). Customer browse/cart/orders are real.

Verified this session (real Docker stack, E2E through the gateway): all 8 containers
`(healthy)`; `/health` on 5000–5003 OK; gateway proxy → public `GET /restaurants`
returns the 7 seeded restaurants; signed an HS256 JWT (gateway secret) → **add-item**
(cart east-west fetched the authoritative price 120000, server total 240000) →
**checkout 202** → **order-service consumed `CartCheckoutEvent` from RabbitMQ** and created
a **PENDING order, total 240000** (server-recomputed), visible via owner-scoped
`GET /orders`; cart cleared after checkout. JWT A/B: any validly-signed token with a
non-empty `sub` is accepted (email/roles optional); a bad-signature token → 401.

> The committed `.env` files were temporarily flipped to host-mode for an earlier
> host-run attempt, then **reverted to Docker-mode** (the repo's documented default) once
> we moved to Docker. DB seed data (7 restaurants / 5 menus / 7 items / 4 orders) survived
> in the named volumes from the prior session.

---

## Troubleshooting (from the DevOps blueprint)

- **Race condition — NestJS boots before Postgres is ready.** Postgres needs ~5–10s to
  initialise. Mitigations:
  1. **Healthchecks** are already defined in `docker-compose.yml`. When the app
     services get dockerized, gate them with
     `depends_on: { <db>: { condition: service_healthy } }`.
  2. **Retry on connect** in app startup (try/catch + a 3–5s delay loop) when opening the
     Prisma / broker connection.
- **`Connection refused` from a container** → you used `localhost` instead of the
  service name. See *Connection rules* above.
- **Host port already in use** → another Docker stack on this machine holds
  `5432`/`5672`/`15672`/`6379`, so the host ports here were remapped to
  `5532`/`5673`/`15673`/`6380` (restaurant-db kept `5431`). Container-internal ports are
  unchanged, so in-Docker (service-name) connections are unaffected. If a bind still fails,
  pick another free host port and update the host-mode connection string.
- **`nest build` produces a half-empty `dist` → `Cannot find module './app.module'` (or a
  missing `*.port.js`/`*.module.js`) at runtime.** Cause: `incremental: true` in `tsconfig.json`
  conflicts with nest-cli's `deleteOutDir: true` — the `.tsbuildinfo` lives at the project root
  (`apps/<svc>/tsconfig*.tsbuildinfo`), survives the `dist` wipe, and makes `tsc` skip re-emitting
  files you didn't touch since the last build. Fix: `rm apps/<svc>/*.tsbuildinfo` + `rm -rf
  apps/<svc>/dist`, then rebuild. **cart-service dropped `incremental` to avoid this**;
  restaurant-service & api-gateway still carry it (do the clean-rebuild dance there, or drop it too).
  **UPDATE 2026-06-22: `incremental` was DROPPED from both `api-gateway` and `restaurant-service`
  `tsconfig.json`** (all 4 services are now consistent), after restaurant-service's host build
  silently produced an empty `dist` (`Cannot find module 'dist/main.js'`) from this exact bug.
- **Shared `@prisma/client` gets clobbered between services (pnpm monorepo).** restaurant-service and
  order-service both depend on `@prisma/client@^6.2.0`, so pnpm resolves them to the **same** physical
  package, and `prisma generate` writes the generated client INTO it. Running one service's
  `prisma generate` (or `build`/`lint`, which call it) **overwrites** the other's client → at runtime the
  wrong models load and you get `Cannot read properties of undefined (reading 'findUnique')` (i.e.
  `prisma.order` is undefined because the client now reflects the restaurant schema). **Fix: regenerate the
  target service's client right before running it** (`pnpm --filter <svc> exec prisma generate`, or just
  `build`), and don't run another service's generate in between. In Docker each service has its own
  `node_modules`, so this is a host-dev-only gotcha. (A future fix: give each service its own Prisma
  `output` dir via the generator block.)
- **⛔ On WINDOWS, restaurant-service and order-service CANNOT run at the same time on the HOST**
  (discovered 2026-06-22, the first time all 4 ran together on host). It's the clobber above made
  *unrecoverable*: the in-memory trick (generate svc A → start A → it loads A's client into RAM →
  generate B) fails because the **running process holds `query_engine-windows.dll.node` locked**, so
  `prisma generate` for the other service dies with `EPERM: operation not permitted, rename …
  query_engine-windows.dll.node`. The shared `.prisma/client` dir can back only ONE running service.
  **Resolution: run the full stack in Docker** (each container has its own `node_modules` + generated
  client + engine — no sharing, no lock). The permanent host fix remains separate Prisma `output` dirs.
- **Node can't run a TS `enum` exported from a raw-source workspace package.** The shared packages
  resolve to `src/index.ts` (their `exports`), so a runtime consumer loads them through **Node's
  type-stripping** loader, which rejects `enum` (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` — it needs code
  generation, not just type erasure). It only bit when order-service became the **first runtime consumer**
  of `OrderStatus`; the others import type-only/`const` exports, which strip cleanly. **Fix: `OrderStatus`
  is now a `const` object + union type** (same `import { OrderStatus }` surface for both value and type),
  not a TS `enum`. Keep new shared runtime values strip-friendly (`as const`, plain consts) — no `enum`,
  no namespaces — unless these packages start emitting compiled JS.
- **An ambient `PORT` env var shadows `.env` (@nestjs/config / dotenv).** dotenv does **not** override a
  variable already present in `process.env`, so if the host shell has e.g. `PORT=5001` set, it wins over
  the service's `.env` `PORT=5003` and the app silently binds the wrong port. Set the intended `PORT`
  explicitly when launching on the host (`$env:PORT="5003"; pnpm --filter ... start`), or unset the ambient one.

---

## Decisions log

- **pnpm workspaces** (installed: pnpm 10.33.2) over npm/yarn — the de-facto Turborepo
  standard. Pinned via root `packageManager`.
- **Dropped the obsolete `version:` key** from `docker-compose.yml` — Compose v2 ignores
  it and warns.
- **Remapped host ports** (order-db→`5532`, cart-redis→`6380`, message-broker→`5673`/`15673`)
  on 2026-06-13 to coexist with another running Docker stack (eshopdb / messagebus /
  distributedcache). Container-internal ports unchanged.
- **`.env.example` committed, `.env` git-ignored** per service — keys are documented in
  git while secrets stay local.
- **Money stored in minor units** (`Int`) in Prisma to avoid floating-point bugs.
- Dockerfiles for the **services** are still templates; the **api-gateway** Dockerfile is
  now real — it builds & boots via `pnpm deploy --prod` (de-symlinks the pnpm store into a
  self-contained, prod-only ~58 MB image). Full compose wiring is the dockerization phase.
- **API Gateway = NestJS** (not a bare Express proxy) for stack consistency, kept on port
  **5000** (the whole repo is aligned to it; the reference doc's 8080 was deliberately dropped).
- **CORS only at the gateway** (`app.enableCors`); downstream services keep CORS **OFF** to
  avoid duplicate `Access-Control-Allow-Origin` (the "dual-CORS" trap). See NOTE.md.
- Gateway boots with **`bodyParser: false`** so `http-proxy-middleware` streams POST/PUT
  bodies untouched; it forwards `req.originalUrl` (NestJS `app.use(prefix)` strips `req.url`).
- **Identity trust boundary**: the gateway strips any client-sent `x-user-*` and injects
  `x-user-id` (+email/roles) only from a verified JWT (HS256 pinned), sanitizing CR/LF.
- **Hardened from an adversarial review**: JWT payload shape-validated before trust; malformed
  claims → 401 (no process crash); `proxyTimeout` so a hung upstream → clean 502; route
  matching tightened to a path boundary (`restaurants*` no longer matches `restaurants-secret`).

- **Both services' `tsconfig.json` modernized to `module`/`moduleResolution: "nodenext"`**
  (+ explicit `rootDir: ./src`, dropped the unused `baseUrl`) to clear the TS 6.0/7.0
  deprecation warnings the IDE surfaces (`baseUrl`, `moduleResolution: node10`). Emit stays
  CommonJS (no `"type":"module"`), so `node dist/main.js` is unchanged; both build + typecheck
  + boot verified. The two configs are kept identical on purpose.

### restaurant-service (Giai đoạn 3)

- **Kept the 3-level model** `Restaurant → Menu → MenuItem` (not the blueprint's 2-level
  Restaurant→MenuItem) — a restaurant can hold several named menus. Chosen with the user.
- **Three aggregate roots, each with its own repository** (Restaurant, Menu, MenuItem),
  rather than one big Restaurant aggregate that loads/saves the whole tree. Matches the
  blueprint's `new MenuItem(...)` + `repository.save(menuItem)` and keeps persistence
  simple. Cross-aggregate refs are by **id**, and parent existence is checked in the
  application handler (friendly 404) rather than relying on the FK error.
- **Repository ports are abstract classes in the domain layer**, used directly as NestJS
  DI tokens (`{ provide: MenuItemRepository, useClass: PrismaMenuItemRepository }` in
  `PersistenceModule`). An abstract class imports no framework, so the domain stays pure.
- **`save()` is an upsert keyed on id** ⇒ create-or-update and retry-safe. `id` is
  allocated in the controller (`randomUUID`), so the response returns it immediately and
  the domain entity is fully formed before persistence.
- **Read paths bypass domain+repo** (Bước 3.5): `get-restaurants`/`get-menus` handlers
  inject `PrismaService` and `select` only the columns the client needs — no entity/mapper
  round-trip on reads.
- **Domain stays framework-free**: invariant violations throw `DomainError` (not a Nest
  `HttpException`); `DomainExceptionFilter` maps them → 400 at the edge, and
  `PrismaExceptionFilter` maps P2002→409 / P2003→409 / P2025→404.
- **Money invariant lives in the entity**: `MenuItem.updatePrice` rejects non-integer /
  negative `priceMinor`; the DTO `@IsInt()@Min(0)` is the HTTP-layer guard (defense in depth).
- **Adversarial review fixed a real bug**: nested routes declared a parent hierarchy
  (`/restaurants/:rid/menus/:mid/items/...`) but the handlers ignored the parent path
  params. Now `create-menu-item` and `update-menu-price` verify the menu belongs to the
  path's restaurant (and the item to the path's menu) — a mismatched parent → **404**,
  no silent write. (Removed the now-unused `MenuRepository.existsById`.)
- **Migrations run on the HOST** against `localhost:5431`; the committed `.env` stays in
  Docker-mode (`restaurant-db:5432`) and is overridden inline for host commands.
- **RabbitMQ publishing deferred**: `MenuItemUpdatedEvent` exists in `shared-events` but is
  NOT wired here yet — this phase is HTTP + DB only (decided with the user).

### cart-service (Giai đoạn 4)

- **Rich `Cart` aggregate** (pure domain) enforces the two business rules so handlers can't bypass
  them: the **single-restaurant rule** (every line shares one `restaurantId`) and a
  **server-authoritative total** (`totalMinor` is always derived from the lines; a client total is
  never trusted — Bước 4.3). A `CartItem` value object owns the quantity/price invariants
  (per-line cap = 100). Decided with the user.
- **Repository port pattern** mirrors restaurant-service: `CartRepository` is an abstract class (DI
  token) in the domain; `RedisCartRepository` (infra) is the adapter. Key `food_delivery:cart:{userId}`,
  value = `JSON.stringify(snapshot)`, written with **SETEX (24h TTL, sliding)** so abandoned carts
  self-evict (Bước 4.2). `load()` returns an EMPTY cart (never null) when absent.
- **Authoritative pricing via an east-west call** (decided with the user): on add-item, cart-service
  calls restaurant-service `GET /restaurants/:id/menus` through an outbound `RestaurantCatalogPort`
  (`fetch` adapter + AbortController timeout) to resolve the real name + `unitMinor` + availability.
  Unknown item → **404**, unavailable → **409**, restaurant-service down/timeout → **503**. The client
  sends only `{restaurantId, menuItemId, quantity}` — never money/name.
- **Anti-crash (Bước 4.1), runtime-verified**: `RedisService extends Redis` attaches an `'error'`
  listener (an EventEmitter `'error'` with no listener crashes the process), uses a `commandTimeout` +
  capped `retryStrategy`; every Redis call is try/caught and a failure becomes a clean **503** ("Hệ
  thống cache đang gián đoạn"), not an unhandled rejection. `/health` never touches Redis. Proven: with
  Redis+RabbitMQ DEAD the app still boots, `/health` 200, a cart op 503s, the process survives.
- **5 slices** (decided with the user): get-cart, add-item-to-cart, remove-cart-item, clear-cart,
  checkout-cart. Reads use the aggregate (the cart's only representation IS the Redis blob, unlike
  restaurant-service's SQL read models which bypass the domain).
- **Checkout (Bước 4.4)**: reads the cart, mints a **fresh `cartId` per checkout** (decided with the
  user — `eventId` guards broker redelivery), builds `CartCheckoutEvent`, emits it to RabbitMQ via a
  `@nestjs/microservices` RMQ `ClientProxy` (queue `cart_checkout_queue`, `durable` + `persistent`),
  then clears the cart. It does **NOT** call order-service directly — the event is the only coupling.
  202 Accepted.
- **Checkout reliability hardening (from the adversarial review)**: (a) the publish is bounded by a
  `RABBITMQ_PUBLISH_TIMEOUT_MS` (rxjs `timeout`) so a down/parked broker fails fast → 503 and the cart
  is KEPT for retry, instead of hanging; (b) the post-publish cart delete is **best-effort** (try/catch
  + log, still 202) so a Redis blip after a successful publish can't 503 the user into a retry that —
  under the fresh-`cartId` model — would emit a 2nd event with a new `cartId` and create a **duplicate
  order**. A missed delete self-evicts via TTL.
- **⚠ Known residual limits (carry into order-service)**: delivery is **buffer-acked, not
  broker-confirmed** (Nest's RMQ client uses a non-confirm channel), so a broker crash in the narrow
  window after the socket write but before persistence could lose a checkout; and two **concurrent**
  checkouts for one user (double-click / two tabs) mint two `cartId`s → can create two orders. Robust
  fixes (publisher confirms / transactional outbox; an idempotency key or atomic `GETDEL` consume) are
  deferred. **order-service MUST still enforce UNIQUE(`Order.cartId`)** as documented in `shared-events`.
- **Numeric env vars parsed via `parseIntEnv`** (NaN / ≤ 0 → safe fallback) so a config typo can't
  silently break SETEX or zero-out a timeout.
- **`tsconfig.json` drops `incremental: true`** (unlike the sibling services) because it conflicts with
  nest's `deleteOutDir` and silently breaks the build — see Troubleshooting. Has `skipLibCheck: true`.

### order-service (Giai đoạn 5)

- **Hybrid app (HTTP + RMQ consumer) in ONE process** (decided with the user — full scope incl.
  `update-status`). `main.ts` calls `app.listen()` **before** `startAllMicroservices()` so Prisma's
  `onModuleInit` connects before any message is consumed (no consume-before-DB race). `noAck: false`
  (MANUAL ack) on the RMQ transport; queue + `durable` MUST match cart-service's publisher or the broker
  rejects the redeclaration.
- **Idempotency = `ProcessedEvent(eventId)` ledger + `Order.cartId` UNIQUE, committed in ONE
  `$transaction`** (`PrismaOrderRepository.createForEvent`). The repo owns the ledger (not a separate
  port) so the unit-of-work transaction stays encapsulated in infrastructure — the handler depends only on
  the abstract `OrderRepository` and never sees Prisma/`$transaction`. A fast-path `hasProcessedEvent`
  check skips known dups; the two unique constraints make the check-then-insert **race-proof** (P2002 →
  swallowed as `created:false`). This implements both the blueprint's `eventId` dedup AND the
  shared-events-mandated `UNIQUE(cartId)` business key.
- **Rich `Order` aggregate (pure domain)** owns the invariants: non-empty lines, **server-recomputed
  total** (never trusts the event's `totalMinor` — cross-checked, mismatch → reject), money bounded to fit
  the 32-bit `Int` columns, and the **status state machine** (`changeStatus` enforces legal transitions;
  illegal → `IllegalStateTransitionError` → **409** via a richer `DomainExceptionFilter`; other domain
  errors → 400). `OrderItem` is an **immutable VO** with `create` (validating ingress) **and**
  `fromPersistence` (no re-checks on load). Reads (`get-orders`/`get-order`) bypass domain+repo (Prisma
  direct), owner-scoped by `x-user-id` (404 for non-owners — no IDOR/existence leak).
- **`OrderStatus` shared enum → `const` object + union type** in `shared-types` (see Troubleshooting):
  required so order-service can consume it as a runtime value through Node's type-stripping. Framework-free,
  single source of truth, `@IsEnum(OrderStatus)` still works.
- **OrderCreatedEvent publishing deferred** (decided with the user) — the contract exists in
  `shared-events` but no consumer needs it yet (mirrors restaurant-service deferring its event publish).
- **Hardened by an adversarial multi-lens review** (3 lenses → verify): (a) **poison-message
  classification** — `isTransient` now whitelists only recoverable Prisma **connection/timeout codes**;
  every other known-request code (deterministic data error) is poison → **ack/drop**, not requeue, so it
  can't loop forever / head-of-line-block the queue under `prefetchCount=1`; (b) **money bounds** in the
  domain (`MAX_MONEY_MINOR = 2e9 < INT4 max`) so an over-large/forged amount is rejected as a DomainError
  (poison) instead of overflowing at INSERT and triggering the loop; (c) the **rehydrate path** uses
  `OrderItem.fromPersistence` (no invariant re-checks), matching restaurant-service's convention and the
  aggregate's documented contract — so loading historical orders never re-runs current creation rules.
- **⚠ Residual limits (carry forward):** a *sustained* DB outage still requeues in a loop until recovery,
  and a dropped poison message is logged but not preserved — a **dead-letter queue + backoff** is the
  production fix (deferred). Delivery is still **buffer-acked on the publish side** (cart-service) — see its
  note; the `UNIQUE(cartId)` here is the backstop but can't dedupe two *different* cartIds from a concurrent
  double-checkout. `update-status` is authenticated + owner-scoped but **not role-gated** (any owner can
  drive their order's state machine) — role-based authz (restaurant advances, customer cancels) is deferred.

### web demo — FoodFlow (Giai đoạn 6)

- **Stack chốt với user**: Vite + React 19 + TS + **Tailwind v4** (`@tailwindcss/vite`) + Zustand +
  React Router v7, đặt tại `apps/web`. Dev server cổng **3000** (khớp CORS gateway).
- **Hybrid (chốt với user) qua 1 facade `ApiClient`**: **Live** gọi gateway thật cho endpoint ĐÃ build;
  **Demo** chạy `MockBackend` (mô phỏng 4 service + RabbitMQ/Redis/PG, kể cả luật single-restaurant, giá
  authoritative east-west, idempotency `eventId`+`cartId`, money bounds). **Tính năng mở rộng** (shipper,
  bảng đơn theo nhà hàng, đánh giá, toggle availability, publish `MenuItemUpdatedEvent`) **không có endpoint
  thật → luôn mô phỏng**, kể cả ở Live (có banner nhắc).
- **Auth**: chưa có auth-service → app **tự ký JWT HS256 trong trình duyệt** (Web Crypto) bằng secret nhập ở
  Cài đặt (phải trùng `JWT_SECRET` gateway). `sub` = danh tính = `x-user-id` downstream.
- **Role authz state machine** (demo-only, vì backend chưa role-gate): khách hủy (PENDING/COOKING); nhà hàng
  PENDING→COOKING + hủy; tài xế COOKING→DELIVERING (nhận) + DELIVERING→COMPLETED (giao). Ở `lib/constants.ts`
  `ROLE_TRANSITIONS`/`allowedTransitions`.
- **Trực quan hóa hệ thống** (yêu cầu "highlight phản hồi từ hệ thống đến service"): mọi HTTP hop + event AMQP
  (thật ở Live, mô phỏng ở Demo) ghi vào `activity log` (Zustand) → sơ đồ service nhấp nháy + timeline +
  request/payload inspector (`features/system` + `components/system`), kèm activity dock luôn hiện.
- **Quy trình dựng**: foundation (contract dùng chung) build & verify trước, rồi **fan-out 3 sub-agent song
  song** (customer/restaurant/shipper, mỗi agent 1 thư mục riêng), rồi **review đối nghịch 3 chiều** → 0 lỗi
  contract; đã sửa finding nhỏ (gate toast khi poll nền, `aliveRef`, loading theo từng nút, a11y label).

---

### Dockerization (Giai đoạn 7)

- **Decided with the user (2026-06-22): dockerize all 4 app services** rather than fix the
  host Prisma setup, because in Docker each service has its own `node_modules` → the shared
  `@prisma/client` clobber + the Windows engine-lock EPERM both disappear, and it's the
  intended end-state anyway.
- **3 service Dockerfiles rewritten** from non-working templates to a single workspace stage
  (the templates' runtime stage dropped pnpm's symlink farm → `MODULE_NOT_FOUND`; `pnpm deploy`
  drops Prisma's generated `.prisma/client`). restaurant/order keep dev deps so the **alpine
  query engine** is generated at build and the `prisma` CLI is available for **`migrate deploy`
  on boot**. api-gateway keeps its slim `pnpm deploy --prod` image.
- **All 4 apps added to `docker-compose.yml`** with Docker-mode env via `environment:` (NOT the
  `.dockerignore`d `.env` files), `depends_on: service_healthy` boot chaining, host port maps,
  and per-image `/health` HEALTHCHECK. The gateway's `JWT_SECRET` is set in compose to the dev
  placeholder `dev-only-secret-change-me-2026` (consistent with the DB creds already in compose;
  real deployments should source these from secrets).
- **`incremental` dropped from gateway + restaurant `tsconfig.json`** (now all 4 consistent) —
  it had silently produced an empty `dist` on a host build (see Troubleshooting).
- **`.env` files reverted to Docker-mode** after a brief host-mode detour.
- ⚠ **Residual / future:** images are bigger than ideal (restaurant/order ~922 MB — slim later via
  separate Prisma `output` + multi-stage); **`apps/web` not dockerized** (still a host Vite dev
  server — add an nginx static image + compose service later); migrations run on every container
  start (fine while idempotent; a one-shot migrate job is cleaner for prod).

## Status & next steps

> **Numbering note:** the original blueprint is service-first (services = Phases 2–4,
> gateway = Phase 5). The **API Gateway + Shared Kernel were brought forward and built
> in this session** (the user's "Giai đoạn 2"). The downstream-service phases below are
> unchanged and still pending.

- [x] **Phase 1 — Infrastructure & DevOps**: `docker-compose.yml`, monorepo backbone
      (pnpm + Turborepo), per-service `.env`/`.env.example`, folder structure, starter
      Prisma schemas, shared `events`/`types` packages, `.gitignore`, this `CONTEXT.md`.
- [x] **API Gateway & Shared Kernel** (this session): NestJS gateway on **:5000** —
      CORS-only-at-edge, JWT verify (HS256 pinned) + identity trust boundary, proxy routing
      with `bodyParser:false` (streams bodies) + `proxyTimeout`, `/health`, graceful shutdown,
      working Dockerfile. `shared-events` enriched: `eventId`, `deliveryAddress`,
      `MenuItemUpdatedEvent`, `cartId` on `OrderCreatedEvent`; money/`customerId`/`occurredAt`
      conventions documented in code. Build + typecheck + runtime + container all verified.
- [x] **restaurant-service** (Giai đoạn 3): NestJS app on **:5001**, DDD + CQRS + VSA.
      3-level `Restaurant → Menu → MenuItem`; rich domain entities (pure, framework-free) +
      Data Mappers + Prisma repositories (upsert `save`); 6 slices —
      `create-restaurant`/`get-restaurants`/`create-menu`/`create-menu-item`/
      `update-menu-price`/`get-menus` (reads bypass domain per Bước 3.5). Global prefix
      `api/v1`, **CORS OFF** (gateway owns it), `ValidationPipe`, domain + Prisma exception
      filters, retry-on-connect `PrismaService`. Initial migration applied. Build + typecheck
      + runtime smoke test all pass; an adversarial review hardened the nested-route hierarchy
      (mismatched parent → 404). RabbitMQ event publishing deferred.
- [x] **cart-service** (Giai đoạn 4): NestJS app on **:5002**, DDD + CQRS + VSA, Redis-backed.
      Rich `Cart` aggregate (single-restaurant rule + server-authoritative total) + `CartItem` VO;
      `CartRepository` port → `RedisCartRepository` (SETEX 24h, key `food_delivery:cart:{userId}`);
      authoritative price/name via an east-west `RestaurantCatalogPort` HTTP call; **anti-crash**
      Redis wrapper (Bước 4.1) → clean 503, process survives an outage. 5 slices — get-cart /
      add-item-to-cart / remove-cart-item / clear-cart / checkout-cart. Checkout mints a fresh
      `cartId`, emits `CartCheckoutEvent` to RMQ (`cart_checkout_queue`, durable+persistent, bounded
      publish timeout, best-effort post-publish clear), no direct order-service call. `customerId`
      from the `x-user-id` header only (`@CurrentUserId()`, 401 if missing). Build + typecheck + full
      runtime E2E (incl. RabbitMQ payload assertion + anti-crash run) all pass; an adversarial review
      hardened the checkout publish/clear path.
- [x] **order-service** (Giai đoạn 5): NestJS **hybrid** app on **:5003** (HTTP + RMQ consumer),
      DDD + CQRS + VSA, Postgres via Prisma. Consumes `CartCheckoutEvent` from `cart_checkout_queue`
      (durable, **manual ACK** `noAck:false`) → creates a PENDING `Order` **idempotently**:
      `ProcessedEvent(eventId)` ledger + **`UNIQUE(Order.cartId)`**, both committed in ONE
      `$transaction` (race-proof; P2002 → no duplicate). 4 slices — process-checkout (consumer) /
      get-orders / get-order (owner-scoped) / update-status (status state machine, illegal → 409).
      Server-recomputed + bounded money; `customerId` from `x-user-id` only. Initial migration applied.
      Build + strict typecheck (all 4 services) + full runtime E2E (idempotency: dup eventId + dup cartId
      → 1 order; poison money → dropped, queue not stalled; 10 HTTP cases) all pass. An adversarial
      multi-lens review hardened poison-classification, money bounds, and the rehydrate path.
      `OrderCreatedEvent` publishing deferred (no consumer yet).
- [x] **web demo — FoodFlow** (Giai đoạn 6): Vite + React 19 + TS + Tailwind v4 SPA on **:3000** at
      `apps/web`. 3 vai trò (khách: khám phá/menu/giỏ/đặt/đơn + đánh giá; nhà hàng: tổng quan/thực đơn CRUD/
      đơn đến; tài xế: đơn khả dụng/đang giao) + **bảng trực quan hóa hệ thống** (sơ đồ service nhấp nháy +
      timeline event + request inspector + activity dock). **Hybrid** qua facade `ApiClient`: **Live** gọi
      gateway thật (tự ký JWT HS256 ở client) cho endpoint đã build; **Demo** = `MockBackend` mô phỏng 4
      service + event bus (`cart.checkout`→tạo `Order`, idempotent) + tính năng mở rộng (shipper/đánh giá/bảng
      đơn theo nhà hàng luôn mô phỏng). `tsc --noEmit` + `vite build` xanh; dựng theo foundation → fan-out 3
      sub-agent → review đối nghịch 3 chiều (0 lỗi contract, đã sửa finding nhỏ). Xem mục "How to run (web demo)".
- [x] **Dockerization phase** (Giai đoạn 7, 2026-06-22): all 4 app services now build & run in
      Docker via `docker-compose.yml` (Docker-mode env, `depends_on: service_healthy`, `/health`
      HEALTHCHECKs, restaurant/order `migrate deploy` on boot). 3 service Dockerfiles rewritten to a
      single workspace stage (preserves pnpm symlinks + Prisma generated client/alpine engine);
      gateway keeps its slim `pnpm deploy` image. **Full Live stack verified E2E through the gateway**
      (browse → cart east-west price → checkout → RabbitMQ → order created PENDING, owner-scoped read).
      This also resolves the host-only blocker that restaurant & order can't share one Prisma client on
      Windows. See "How to run (Full Live stack — DOCKERIZED)". Remaining: slim images; dockerize `web`.
- [ ] **web demo — bước tiếp**: chạy smoke-test trên trình duyệt (build+typecheck đã xanh nhưng chưa chạy
      headless trong phiên); cân nhắc thêm `apps/web` vào `docker-compose`/nginx khi dockerize; nối realtime
      thật (WebSocket/SSE) thay polling 5s khi backend publish `OrderCreatedEvent`.

### Session note - web file grouping

- Grouped the web UI by feature/screen ownership: `features/customer`,
  `features/restaurant`, `features/shipper`, `features/system`, `features/auth`, and
  `features/settings` (settings modal moved out of layout). Shared chrome remains in
  `components/layout`; reusable controls remain in `components/ui`; service visualizer
  widgets remain in `components/system`.
- Verification target for this handoff: `pnpm --filter @food-delivery/web build`.
- Git history was rewritten per user request from one web commit into six grouped commits:
  scaffold, foundation/store/UI shell, system+auth, customer screens, restaurant screens,
  and shipper screens. Docs stayed with the scaffold/foundation work instead of a separate
  docs-only commit.

### Session note - local runbook

- Created local `description.md` and added it to `.gitignore` with the rest of the
  session-only notes. It is a Vietnamese/PowerShell runbook for starting Docker
  backing services, applying Prisma migrations, running the four Nest apps on the
  host, running the Vite web app, seeding minimal Live restaurant/menu/item data,
  and checking what "dat" means for Demo and Live modes.
- Captured demo login/persona guidance in `description.md`: there is still no
  auth-service or password validation; the web uses one-click personas and signs
  HS256 JWTs in Live mode with the gateway `JWT_SECRET`. Sample future passwords
  are documented as demo placeholders only.

_Last updated: 2026-06-22._
