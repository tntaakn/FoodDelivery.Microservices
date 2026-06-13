# FoodDelivery.Microservices

Hệ thống Food Delivery theo kiến trúc **Microservices**, áp dụng **DDD + CQRS + Vertical
Slice Architecture (VSA)** trên một **monorepo Turborepo + pnpm**.

## Tech stack

| Hạng mục          | Lựa chọn                                                       |
| ----------------- | -------------------------------------------------------------- |
| Ngôn ngữ          | TypeScript (Node.js ≥ 22)                                      |
| Framework         | NestJS                                                         |
| Kiến trúc         | DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture      |
| Messaging         | RabbitMQ (`@nestjs/microservices` + `amqplib`)                 |
| CSDL quan hệ      | PostgreSQL + Prisma ORM (Repository Pattern)                   |
| Cache / giỏ hàng  | Redis (`ioredis`)                                              |
| Monorepo          | Turborepo + pnpm workspaces                                    |
| Hạ tầng local     | Docker Desktop (`docker compose`)                              |

## Cấu trúc dự án

```text
FoodDelivery.Microservices
├─ apps
│  ├─ api-gateway/              # Trạm gác: kiểm tra JWT, định tuyến tới các service
│  │  └─ src/                   #   (cài đặt ở giai đoạn sau)
│  ├─ restaurant-service/       # Bounded context Nhà hàng (DDD + CQRS + VSA)
│  │  ├─ src/
│  │  │  ├─ domain/             #   Entity/Value Object: Restaurant, Menu, MenuItem
│  │  │  ├─ infrastructure/     #   Prisma client, Repository, RabbitMQ
│  │  │  └─ features/           #   CÁC LÁT CẮT DỌC (vertical slices)
│  │  │     ├─ create-menu/         # controller + command + handler
│  │  │     └─ update-menu-price/   # controller + command + handler
│  │  ├─ prisma/schema.prisma
│  │  ├─ Dockerfile             #   (template — hoàn thiện ở giai đoạn app)
│  │  ├─ .env.example
│  │  └─ package.json
│  ├─ cart-service/             # Giỏ hàng (Redis) — chuẩn VSA
│  │  ├─ src/
│  │  │  ├─ infrastructure/     #   ioredis (Redis), cấu hình RabbitMQ
│  │  │  └─ features/
│  │  │     ├─ add-item-to-cart/    # Thêm món vào giỏ (lưu Redis)
│  │  │     └─ checkout-cart/       # Chốt đơn → bắn CartCheckoutEvent ra RabbitMQ
│  │  ├─ Dockerfile
│  │  ├─ .env.example
│  │  └─ package.json
│  └─ order-service/            # Bounded context Đơn hàng (DDD + CQRS + VSA)
│     ├─ src/
│     │  ├─ domain/             #   Entity: Order, OrderItem, OrderStatus
│     │  ├─ infrastructure/     #   Prisma client, Repository, RabbitMQ
│     │  └─ features/
│     │     ├─ create-order/        # Lắng nghe CartCheckoutEvent để tạo Order
│     │     └─ update-status/       # Cập nhật trạng thái (đang nấu, đang giao...)
│     ├─ prisma/schema.prisma
│     ├─ Dockerfile
│     ├─ .env.example
│     └─ package.json
├─ packages
│  ├─ shared-types/             # Type/enum dùng chung (OrderStatus, LineItem...)
│  └─ shared-events/            # Hợp đồng sự kiện: CartCheckoutEvent, OrderCreatedEvent
├─ docker-compose.yml           # Backing services: Postgres ×2, Redis, RabbitMQ
├─ turbo.json                   # Turborepo task pipeline
├─ pnpm-workspace.yaml
└─ package.json                 # Root workspace + scripts tiện ích (docker:*)
```

## Backing services & ports (`docker-compose.yml`)

| Container (= service name)     | Image                          | Host → Container | Vai trò              |
| ------------------------------ | ------------------------------ | ---------------- | -------------------- |
| `restaurant-db`                | `postgres:15-alpine`           | `5431 → 5432`    | DB `restaurant_db`   |
| `order-db`                     | `postgres:15-alpine`           | `5532 → 5432`    | DB `order_db`        |
| `cart-redis`                   | `redis:7-alpine`               | `6380 → 6379`    | giỏ hàng             |
| `message-broker` (rabbitmq)    | `rabbitmq:3-management-alpine` | `5673` + `15673` | AMQP + Management UI |

- Postgres (dev): `food_delivery_user` / `SecurePassword123`
- RabbitMQ (dev): `guest` / `guest` — UI: <http://localhost:15673>
- Tất cả dùng chung mạng bridge `food-delivery-net`.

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

> `pnpm install` at the repo root once the services start declaring real
> dependencies (the workspace package.json files are minimal stubs for now).

---