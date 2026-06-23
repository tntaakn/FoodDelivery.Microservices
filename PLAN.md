# PLAN - FoodDelivery.Microservices

Last updated: 2026-06-23

This file tracks the requested functions, technologies, current progress, and
what remains before the project feels complete.

## Progress Overview

| Area | Status | Done | Missing / next |
| --- | --- | --- | --- |
| Monorepo foundation | Done | Turborepo, pnpm workspaces, Node 22, shared packages | Add CI once test/lint strategy is decided |
| Docker backend | Done | Compose runs Postgres x2, Redis, RabbitMQ, api-gateway, restaurant, cart, order | Slim service images, add one-shot migration job for production-like setup |
| API Gateway | Done | CORS edge, HS256 JWT verification, trusted `x-user-*` headers, proxy routing, healthcheck | Add real auth integration when auth-service exists |
| Restaurant service | Done | Restaurant/menu/menu item CRUD slices, Prisma, DDD/CQRS/VSA, parent route validation | Publish `MenuItemUpdatedEvent`, add more admin/menu operations if needed |
| Cart service | Done | Redis cart, single-restaurant rule, authoritative price lookup, checkout event publish | Publisher confirms or transactional outbox, stable idempotency key or atomic checkout consume |
| Order service | Done | RabbitMQ consumer, idempotent order creation, owner-scoped queries, status state machine | Role-based authorization, `OrderCreatedEvent`, DLQ/backoff |
| Web demo | Mostly done | Customer, restaurant, shipper, system visualization, Demo/Live modes | Dockerize web, browser smoke tests, replace simulated features with real APIs |
| Local runbook | Done | `CONTEXT.md` is the only context/runbook source | Keep `README.md` short and sync major command changes |

## Requested / Planned Features

### Authentication And Users

Status: Not started.

Current behavior:

- The web app uses demo personas.
- In Live mode, the web app signs HS256 JWTs in the browser with the gateway
  secret entered in Settings.
- Gateway verifies JWTs and injects trusted identity headers.

Missing:

- Real auth-service.
- User database.
- Password validation.
- Signup/login/logout endpoints.
- Refresh tokens or session strategy.
- Role and permission model shared across backend services.

### Role-Based Authorization

Status: Partial.

Current behavior:

- Gateway authenticates protected routes.
- Order queries are owner-scoped.
- The web demo models customer, restaurant, and shipper roles.

Missing:

- Backend role gates for order status transitions.
- Restaurant owner authorization for restaurant/menu management.
- Shipper authorization for accepting and completing deliveries.
- A final contract for `x-user-roles` format and parsing downstream.

### Restaurant And Menu Management

Status: Core backend done, richer product features pending.

Done:

- Create restaurant.
- List restaurants.
- Create menu.
- List menus with items.
- Create menu item.
- Update menu item price.
- Validate nested restaurant/menu/item path ownership.

Missing:

- Update restaurant/profile details.
- Update menu/menu item name, description, and availability through real backend
  endpoints.
- Delete/archive menu items.
- Restaurant order board backed by real order queries.
- Publish `MenuItemUpdatedEvent` for price/availability changes.

### Cart And Checkout

Status: Core backend done.

Done:

- Redis cart with TTL.
- Add, remove, clear, get cart.
- Single-restaurant cart invariant.
- Server-authoritative item price/name from restaurant service.
- Checkout publishes `CartCheckoutEvent`.
- Cart is cleared after publish on a best-effort basis.

Missing:

- Stronger publish guarantee through publisher confirms or transactional outbox.
- Better double-click protection with stable idempotency key or atomic Redis
  consume.
- Cart revalidation from `MenuItemUpdatedEvent`.

### Orders

Status: Core backend done.

Done:

- Consume checkout event.
- Create `PENDING` order idempotently.
- Deduplicate by `eventId` and `cartId`.
- List current user's orders.
- Get current user's order detail.
- Update status through domain state machine.

Missing:

- Role-based status permissions.
- Restaurant-facing and shipper-facing order query endpoints.
- Publish `OrderCreatedEvent`.
- Delivery assignment model.
- Cancellation/refund rules.
- Dead-letter queue and retry backoff.

### Shipper Workflow

Status: Simulated in web only.

Done:

- Demo screens for available deliveries and active deliveries.
- Simulated transitions from `COOKING` to `DELIVERING` to `COMPLETED`.

Missing:

- Backend delivery/assignment bounded context or order-service extension.
- APIs for available deliveries, accept delivery, complete delivery.
- Shipper identity and authorization.
- Real-time delivery updates.

### Reviews And Ratings

Status: Simulated in web only.

Done:

- Customer-facing demo review flow.
- UI rating components.

Missing:

- Review service or order-service extension.
- Review persistence.
- Eligibility rule: only completed orders can be reviewed.
- Restaurant aggregate/rating read model.

### Realtime / Notifications

Status: Simulated or polling.

Done:

- Web system visualization logs requests and events.
- Demo mode simulates event flow.
- Some screens poll.

Missing:

- WebSocket or SSE gateway.
- Backend event publishing for order lifecycle updates.
- Notification delivery model.
- Replacement of polling in the web app.

### Observability And System Visualization

Status: Demo UI done, backend observability pending.

Done:

- Web system page visualizes HTTP hops and event activity.
- Activity dock and request inspector exist.

Missing:

- Correlation IDs across gateway and services.
- Structured logging standard.
- Metrics/tracing.
- Dashboard fed by real backend telemetry.

### Dev Experience, Tests, And Quality

Status: Partial.

Done:

- TypeScript type-check scripts.
- Docker Compose local backend.
- Healthchecks.
- Consolidated docs in `CONTEXT.md`, `README.md`, and this `PLAN.md`.

Missing:

- ESLint/Prettier configuration.
- Unit tests for domain invariants.
- Integration tests for service endpoints.
- E2E tests for checkout/order flow.
- Playwright smoke tests for web.
- CI pipeline.

## Near-Term Suggested Order

1. Add a small seed script so a fresh Docker volume has demo restaurants, menus,
   items, and optional demo orders.
2. Add backend role gates for order status updates.
3. Add real restaurant order-board endpoints.
4. Dockerize `apps/web` and add it to Compose.
5. Add a browser smoke test for Demo mode and Live mode.
6. Decide auth-service scope before expanding user-specific features.
