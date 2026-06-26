# FoodDelivery.Microservices

FoodDelivery.Microservices is a food delivery demo platform built with
TypeScript microservices. It uses NestJS, DDD, CQRS, Vertical Slice Architecture,
PostgreSQL, Redis, RabbitMQ, Prisma, Keycloak, and a React web UI split into
role-specific app flavors.

The backend is dockerized. The frontend apps currently run on the host with
Vite and call the local API Gateway for implemented endpoints.

## Main Features

- API Gateway on port 5000 for CORS, JWT verification, and route proxying.
- Restaurant service for restaurants, menus, menu items, and menu item pricing.
- Cart service backed by Redis, with server-authoritative item pricing from the
  restaurant service.
- Checkout flow through RabbitMQ using `CartCheckoutEvent`.
- Order service that consumes checkout events, creates orders idempotently, owns
  shipper assignment + the two-sided restaurant/shipper pickup handoff inside the
  Order aggregate (optimistic concurrency), and auto-cancels VNPay orders left
  unpaid past the timeout (saga compensation).
- Payment service for VNPay sandbox URL generation, return handling, and IPN
  event publishing.
- Reliable messaging across all services: a transactional **Outbox** (order +
  restaurant) drained by a relay with **Publisher Confirms**, plus per-queue
  **dead-letter queues** and **delayed exponential-backoff retries** on every
  consumer.
- Menu price/availability changes propagate from restaurant-service to
  cart-service via `MenuItemUpdatedEvent`, revalidating affected carts.
- Chat service for order-scoped shipper/customer and shipper/restaurant
  conversations opened and closed by order lifecycle events.
- User profile service for Keycloak-backed app profiles, compact order history
  snapshots, and customer order statistics.
- Keycloak local OIDC login/register for customer, restaurant, shipper, and
  admin app flavors.
- React frontend split by role/app: system tracking on 3000, customer on 3001,
  restaurant on 3002, and shipper on 3003.
- System tracking dashboard covers the current local topology: frontend apps,
  API Gateway, Keycloak, backend services on 5001-5006, Redis, RabbitMQ, and the
  four PostgreSQL databases.
- Frontend apps always call the local API Gateway for implemented endpoints.

## Tech Stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js >= 22 |
| Package manager | pnpm 10.33.2 |
| Monorepo | Turborepo + pnpm workspaces |
| Backend | NestJS + TypeScript |
| Architecture | DDD + CQRS + Vertical Slice Architecture |
| Database | PostgreSQL + Prisma |
| Cache | Redis |
| Messaging | RabbitMQ |
| Identity | Keycloak local OIDC |
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 + Zustand |
| Local infra | Docker Compose |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Host-run Vite apps"]
    System["system-tracking\n:3000"]
    Customer["customer-app\n:3001"]
    RestaurantApp["restaurant-app\n:3002"]
    Shipper["shipper-app\n:3003"]
  end

  Gateway["api-gateway\nNestJS :5000\nCORS + JWT + proxy"]
  Keycloak["keycloak\nOIDC :8080"]
  VNPay["VNPay sandbox"]

  Browser -->|HTTP API| Gateway
  Browser -->|OIDC login/register| Keycloak
  Gateway -->|JWKS validation| Keycloak
  VNPay -->|return / IPN| Gateway

  subgraph Services["Dockerized backend services"]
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

Every emitted event is written to a DB **Outbox** in the same transaction as the
business change and relayed with **Publisher Confirms**. Each consumer queue has a
`<queue>.dlq` dead-letter queue and `<queue>.retry.<ttl>ms` delay queues for
exponential-backoff retries.

## Services

| Service | URL | Role |
| --- | --- | --- |
| system-tracking | `http://localhost:3000` | Admin + system dashboards |
| customer-app | `http://localhost:3001` | Customer frontend |
| restaurant-app | `http://localhost:3002` | Restaurant frontend |
| shipper-app | `http://localhost:3003` | Shipper frontend |
| api-gateway | `http://localhost:5000` | Browser-facing edge |
| restaurant-service | `http://localhost:5001` | Restaurant/menu APIs |
| cart-service | `http://localhost:5002` | Cart APIs |
| order-service | `http://localhost:5003` | Order APIs and RabbitMQ consumer |
| payment-service | `http://localhost:5004` | VNPay URL/IPN integration |
| chat-service | `http://localhost:5005` | Order-scoped chat APIs and lifecycle consumer |
| user-profile-service | `http://localhost:5006` | App profiles and order history snapshots |
| keycloak | `http://localhost:8080` | Local OIDC identity provider |
| RabbitMQ UI | `http://localhost:15673` | Broker management UI |

RabbitMQ dev login: `guest` / `guest`.
Keycloak admin login: `admin` / `admin`.

Keycloak sample users:

- `admin` / `admin123` -> `admin`
- `lan` / `customer123` -> `customer`
- `pho1979` / `restaurant123` -> `restaurant` (owns Pho 1979)
- `buncha` / `restaurant123` -> `restaurant` (owns Bun Cha Ha Noi)
- `comtam` / `restaurant123` -> `restaurant` (owns Com Tam Sai Gon)
- `pizzaforno` / `restaurant123` -> `restaurant` (owns Pizza Forno)
- `shipperhung` / `shipper123` -> `shipper`

Each restaurant account is bound to one restaurant via its `restaurant_id` claim;
the restaurant app only shows and manages that restaurant's orders and menu. To
fulfill an order, log in as the operator of the restaurant it was placed at.

## Quick Start

```bash
corepack enable
pnpm install
docker compose up -d --build
docker compose ps
```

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

Run frontend apps:

```bash
pnpm --filter @food-delivery/web dev:system
pnpm --filter @food-delivery/web dev:customer
pnpm --filter @food-delivery/web dev:restaurant
pnpm --filter @food-delivery/web dev:shipper
```

Open `http://localhost:3000`, `:3001`, `:3002`, or `:3003` depending on the app.

In any frontend app, open Settings and use:

- Gateway URL: `http://localhost:5000`

Login/register uses Keycloak Authorization Code + PKCE. Registration is exposed
from the customer app; restaurant, shipper, and admin use the seeded accounts
above. After login/register, the frontend best-effort syncs the current
Keycloak identity to `user-profile-service` through the gateway.

The session stays alive on its own: a background timer refreshes the access
token shortly before it expires, which also keeps the Keycloak SSO session from
idling out, so an active user is no longer logged out mid-session. The realm sets
generous token lifespans (access token 15 min, SSO idle 1 hour) so idle or
backgrounded tabs are not signed out prematurely. Refresh failures only sign the
user out on a definitive `invalid_grant`; transient network/timeout/5xx/429
errors keep the session and retry.

Logging in goes straight to the Keycloak authorize endpoint with `prompt=login`
(which forces a fresh credential prompt and supports switching accounts), so it
no longer detours through a logout hop that could show Keycloak's "Do you want to
log out?" confirmation page when no `id_token` is held — the cause of the
previous "must log out before you can log in again" behavior. The explicit logout
button still clears the SSO session (passing `id_token_hint` when available).

The Keycloak callback has explicit error handling and a token-exchange timeout,
so redirect/origin/role issues should render an error screen instead of hanging
on the login completion spinner. Detailed troubleshooting lives in
`CONTEXT.md`.

## Seed Data

`restaurant-service` runs an idempotent Prisma seed on startup. It creates four
active restaurants with available menu items for checkout: `Pho 1979`,
`Bun Cha Ha Noi`, `Com Tam Sai Gon`, and `Pizza Forno`. Seed restaurant, menu,
and menu item IDs are fixed UUIDs so cart validation and checkout work from a
fresh or refreshed database.

## Order Lifecycle

Checkout creates an order through RabbitMQ. COD orders and paid VNPay orders
enter `COOKING`, which the UI labels as "Đang chuẩn bị".

Shippers can claim unassigned preparing orders. Claiming an order reserves it for
that shipper and opens the order chats, but does not move the order to
`DELIVERING`.

Pickup requires both sides to confirm: the restaurant clicks "Đã giao cho tài
xế" and the assigned shipper clicks "Đã nhận hàng". The order moves to
`DELIVERING` only after both confirmations exist. From there, the shipper can
mark the order completed or cancel it when the recipient cannot be contacted.

These transitions are now enforced by the `Order` aggregate (with optimistic
concurrency), and only the owning restaurant (matched by the trusted
`x-restaurant-id` claim) or the assigned shipper may drive them.

A paid VNPay order is completed by a `payment.completed` event published from
**both** the server-to-server IPN (authoritative in production) and the
signature-verified browser **return** URL (idempotent). The return path lets a
paid order leave `PENDING` even on localhost, where VNPay cannot reach the host's
IPN endpoint; the order detail page reads the `paymentStatus` and shows a "Đã
thanh toán" badge. An order that is genuinely never paid no longer stays `PENDING`
forever: a background sweep auto-cancels orders left unpaid past
`ORDER_PAYMENT_TIMEOUT_MS` (default 10 minutes) and emits the cancellation events,
so downstream read models and chats are reverted/closed.

## Useful Commands

```bash
pnpm build
pnpm lint
pnpm --filter @food-delivery/web build
docker compose logs -f
docker compose down
docker compose down -v
```

`docker compose down -v` removes local database, Redis, RabbitMQ, and Keycloak
volumes.

## Project Layout

```text
apps/
  api-gateway/          NestJS gateway: CORS, JWT, proxy routing
  restaurant-service/   Restaurant/Menu/MenuItem bounded context
  cart-service/         Redis cart and checkout event publisher
  order-service/        Order bounded context and checkout event consumer
  payment-service/      VNPay integration and payment event publisher
  chat-service/         Order-scoped chat bounded context
  user-profile-service/ Keycloak-backed profile and order history read model
  web/                  Vite React frontend apps
config/
  keycloak/             Local realm import for Keycloak
packages/
  shared-events/        Event contracts
  shared-messaging/     Queue-name contract (QUEUE_NAMES), DLQ/retry naming, backoff policy, outbox contract
  shared-types/         Shared runtime-safe types/constants
docker-compose.yml      Backend services and infrastructure
CONTEXT.md              Single source of project context and runbook notes
PLAN.md                 Roadmap, progress, and known gaps
```

## Current Limitations

- Restaurant ownership is fully modeled: each restaurant has its own Keycloak
  operator account (`restaurant_id` claim), and ownership is enforced on the order
  board, order status/cancel, and every menu write. Shippers are still a single
  seeded account with first-come assignment (no persisted roster).
- Reviews remain simulated in the frontend apps.
- Chat is persisted and lifecycle-managed, but realtime transport is still HTTP
  polling; WebSocket/SSE is planned.
- System tracking is still an in-browser session visualizer, not a backend-wide
  telemetry collector, and does not yet visualize the `menu_item_updated_queue` or
  the DLQ/retry queues.
- The frontend apps are not in Docker Compose yet.
- There is no automated test suite yet.

> Resolved in the 2026-06-26 passes: transactional Outbox, Publisher Confirms,
> dead-letter queues + backoff retries, VNPay-timeout saga compensation, the
> `Order` aggregate owning delivery/handoff state, the `MenuItemUpdatedEvent`
> flow, and — in the follow-up pass — per-restaurant operator accounts with
> board/order/menu ownership, VNPay completion on the verified return URL, the
> login/token-lifespan fixes, and the `QUEUE_NAMES` queue-name contract. See
> `CONTEXT.md` and `REPORT.md`.

For detailed decisions, runbook notes, and troubleshooting, read `CONTEXT.md`.
