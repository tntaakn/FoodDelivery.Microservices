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

> Các thư mục `domain/`, `infrastructure/`, `features/*` sẽ được tạo & lấp đầy dần ở
> từng giai đoạn cài đặt. Git không theo dõi thư mục rỗng nên hiện chúng chưa có file.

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
- ℹ️ Cổng **host** đã đổi (order-db `5532`, cart-redis `6380`, rabbitmq `5673`/`15673`) để
  tránh đụng một stack Docker khác trên máy. Cổng **bên trong** container vẫn là
  `5432`/`6379`/`5672`/`15672`, nên kết nối qua tên service (chế độ Docker) KHÔNG đổi.

## ⚠️ Lưu ý quan trọng

### 1. Trong Docker — KHÔNG kết nối bằng `localhost`
Mỗi container có loopback riêng, nên `localhost` bên trong container trỏ về **chính nó**.
Docker có sẵn **Embedded DNS** ánh xạ **tên service** → IP container. Vì vậy:

- **Chạy app trong Docker:** dùng **tên service** + **cổng container**
  → `restaurant-db:5432`, `order-db:5432`, `cart-redis:6379`, `message-broker:5672`.
- **Chạy app trên host** (`pnpm dev`, app chưa đóng gói Docker): dùng `localhost` + **cổng host**
  → `localhost:5431` (restaurant-db), `localhost:5532` (order-db), `localhost:6380` (redis), `localhost:5673` (rabbitmq).

Mỗi file `.env.example` đều ghi chú sẵn cả hai cách kết nối.

### 2. Quản lý `.env` riêng cho từng service
Mỗi app giữ file `.env` riêng tại thư mục gốc của nó. `.env` bị **git-ignore**; chỉ
`.env.example` được commit làm template. Khởi tạo bằng cách copy:

```bash
cp apps/api-gateway/.env.example        apps/api-gateway/.env
cp apps/restaurant-service/.env.example apps/restaurant-service/.env
cp apps/cart-service/.env.example       apps/cart-service/.env
cp apps/order-service/.env.example      apps/order-service/.env
```

### 3. Race condition khi khởi động (NestJS chạy trước khi DB sẵn sàng)
Postgres cần ~5–10s để khởi tạo. Hai biện pháp:
1. **Healthcheck** đã có sẵn trong `docker-compose.yml`. Khi đóng gói app vào Docker,
   gate bằng `depends_on: { <db>: { condition: service_healthy } }`.
2. **Retry khi connect** trong code khởi động (try/catch + vòng lặp trì hoãn 3–5s) lúc
   mở kết nối Prisma / RabbitMQ.

### 4. Trùng cổng với stack Docker khác trên máy
Trên máy hiện tại, các cổng `5432`/`5672`/`15672`/`6379` đã bị một stack khác chiếm, nên
host port của dự án được đổi sang `5532`/`5673`/`15673`/`6380` (xem bảng trên). Nếu vẫn gặp
`port is already allocated`, chọn một cổng host trống khác trong `docker-compose.yml` và cập
nhật lại chuỗi kết nối ở **chế độ host**. Cổng nội bộ container không cần đổi.

## Chạy (Giai đoạn 1 — Hạ tầng)

```bash
pnpm docker:up        # docker compose up -d  → dựng backing services
pnpm docker:ps        # kiểm tra trạng thái / health
pnpm docker:logs      # xem log realtime
pnpm docker:down      # dừng (giữ nguyên dữ liệu trong volume)
pnpm docker:reset     # dừng + xóa volume (xóa sạch dữ liệu DB/giỏ hàng)
```

> Ghi chú nội bộ thêm về phiên làm việc (quy ước, lộ trình) nằm trong `CONTEXT.md`
> (file này được git-ignore).
