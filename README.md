# FoodDelivery.Microservices

FoodDelivery.Microservices is a food delivery demo platform built with
TypeScript microservices. It uses NestJS, DDD, CQRS, Vertical Slice Architecture,
PostgreSQL, Redis, RabbitMQ, Prisma, and a React web UI that can run against real
backend services or a simulated demo backend.

The backend is dockerized. The frontend apps currently run on the host with
Vite.

## Main Features

- API Gateway on port 5000 for CORS, JWT verification, and route proxying.
- Restaurant service for restaurants, menus, menu items, and menu item pricing.
- Cart service backed by Redis, with server-authoritative item pricing from the
  restaurant service.
- Checkout flow through RabbitMQ using `CartCheckoutEvent`.
- Order service that consumes checkout events, creates orders idempotently, and
  exposes owner-scoped order APIs.
- React frontend split by role/app: system tracking on 3000, customer on 3001,
  restaurant on 3002, and shipper on 3003.
- Hybrid web data mode: Demo uses an in-browser mock backend, Live calls the
  real API Gateway for implemented endpoints.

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
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 + Zustand |
| Local infra | Docker Compose |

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
| RabbitMQ UI | `http://localhost:15673` | Broker management UI |

RabbitMQ dev login: `guest` / `guest`.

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
```

Run frontend apps:

```bash
pnpm --filter @food-delivery/web dev:system
pnpm --filter @food-delivery/web dev:customer
pnpm --filter @food-delivery/web dev:restaurant
pnpm --filter @food-delivery/web dev:shipper
```

Open `http://localhost:3000`, `:3001`, `:3002`, or `:3003` depending on the app.

For Live mode in any frontend app, open Settings and use:

- Gateway URL: `http://localhost:5000`
- JWT secret: `dev-only-secret-change-me-2026`

The frontend signs demo JWTs in the browser because the project does not have a
real auth service yet.

## Useful Commands

```bash
pnpm build
pnpm lint
pnpm --filter @food-delivery/web build
docker compose logs -f
docker compose down
docker compose down -v
```

`docker compose down -v` removes local database, Redis, and RabbitMQ volumes.

## Project Layout

```text
apps/
  api-gateway/          NestJS gateway: CORS, JWT, proxy routing
  restaurant-service/   Restaurant/Menu/MenuItem bounded context
  cart-service/         Redis cart and checkout event publisher
  order-service/        Order bounded context and checkout event consumer
  web/                  Vite React frontend apps
packages/
  shared-events/        Event contracts
  shared-types/         Shared runtime-safe types/constants
docker-compose.yml      Backend services and infrastructure
CONTEXT.md              Single source of project context and runbook notes
PLAN.md                 Roadmap, progress, and known gaps
```

## Current Limitations

- No real auth-service or password validation yet.
- Backend role-based authorization for order status updates is not complete.
- Shipper workflow, reviews, restaurant-wide order board, and realtime are still
  simulated in the frontend apps.
- The frontend apps are not in Docker Compose yet.
- There is no committed seed script or automated test suite yet.

For detailed decisions, runbook notes, and troubleshooting, read `CONTEXT.md`.
