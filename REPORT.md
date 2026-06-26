# REPORT — Phân tích kiến trúc dự án FoodDelivery.Microservices

> Báo cáo kỹ thuật chi tiết, biên soạn từ việc đọc trực tiếp mã nguồn (không suy diễn từ tài liệu).
> Biên soạn gốc 2026-06-25; **cập nhật toàn diện 2026-06-26** để khớp với trạng
> thái hiện tại của mã nguồn (mọi mục dưới đây phản ánh code *sau* các đợt hardening,
> không còn là ảnh chụp cũ). Mọi đường dẫn file là tương đối từ thư mục gốc repository.
>
> Phạm vi phân tích: **7 service backend NestJS** (6 service nghiệp vụ + 1 API
> Gateway — xem giải thích "7 service" ở mục 4.2), 1 ứng dụng frontend (React/Vite,
> 4 "app flavor"), 3 thư viện dùng chung (`packages/*`: `shared-events`,
> `shared-types`, `shared-messaging`), và toàn bộ hạ tầng (`docker-compose.yml`,
> Keycloak realm, Turborepo).

---

> ## ⟳ Lịch sử hardening (tóm tắt) — toàn bộ đã hiện thực & kiểm chứng runtime
>
> Báo cáo này phản ánh trạng thái **hiện tại** của code. Hai đợt hardening đã biến
> các "khoảng trống" mà bản nháp 2026-06-25 nêu ra thành tính năng đã chạy thật
> (kiểm chứng bằng cách dựng stack `docker compose up -d --build` và chạy thử trực
> tiếp với **token Keycloak thật** — xem Phụ lục cuối báo cáo).
>
> **Đợt 1 — Độ tin cậy, Saga, Outbox, DDD, Ownership:**
> 1. **Transactional Outbox** — `order-service` + `restaurant-service` có bảng
>    `OutboxMessage`; sự kiện ghi *trong cùng transaction* với thay đổi nghiệp vụ,
>    `OutboxRelay` đẩy lên broker. Hết dual-write.
> 2. **Publisher Confirms** — mọi producer (relay + cart + payment) dùng
>    `RabbitGateway` kênh confirm; publish chỉ "xong" khi broker đã nhận bền.
> 3. **DLQ + retry backoff** — mỗi queue consumer có `<queue>.dlq` + các hàng
>    `<queue>.retry.<ttl>ms` (10s/30s/120s); poison/hết lượt vào DLQ.
> 4. **Saga compensation** — worker quét đơn VNPay kẹt `PENDING` quá
>    `ORDER_PAYMENT_TIMEOUT_MS` (10 phút) và tự huỷ; an toàn race nhờ optimistic version.
> 5. **Order aggregate hết split-brain** — shipper/handoff + cột `version` nay thuộc
>    aggregate; bỏ hết `updateMany`/`$transaction` quanh domain.
> 6. **`MenuItemUpdatedEvent` đã nối dây** — restaurant phát (qua outbox), cart
>    (nay HYBRID) tiêu thụ để cập nhật giá / gỡ món hết hàng khỏi giỏ.
>
> **Đợt 2 — Sửa lỗi vận hành (2026-06-26, đợt này):**
> 7. **Per-restaurant ownership hoàn chỉnh** — mỗi nhà hàng có **một tài khoản vận
>    hành riêng** trong Keycloak (`pho1979`, `buncha`, `comtam`, `pizzaforno`), mỗi
>    tài khoản mang claim `restaurant_id` của đúng nhà hàng. Console nhà hàng (FE)
>    bị **khoá vào đúng nhà hàng của token** — bỏ hẳn dropdown "chọn nhà hàng". BE
>    bắt buộc quyền sở hữu trên *bảng đơn* (`GET /orders/restaurant/:id`), *cập nhật
>    đơn* và *mọi thao tác ghi menu*. Khắc phục lỗi "nhà hàng bấm xác nhận đơn lại
>    báo 403" (do trước đây xem được đơn của nhà hàng khác).
> 8. **VNPay hoàn tất khi deploy & local** — URL *return* (trình duyệt quay về) nay
>    cũng verify chữ ký HMAC rồi publish `payment.completed` (**idempotent**), nên đơn
>    rời `PENDING` ngay cả khi IPN server-to-server không tới được `localhost`. IPN
>    vẫn là nguồn chính khi deploy. FE đọc `paymentStatus`, hiện toast + nhãn "Đã
>    thanh toán". Khắc phục lỗi "đã thanh toán nhưng vẫn báo giao dịch hết hạn".
> 9. **Phiên đăng nhập ổn định** — realm đặt vòng đời token rộng hơn
>    (`accessTokenLifespan=900s`, `ssoSessionIdleTimeout=3600s`, max 36000s); luồng
>    login bỏ bước "logout-hop" gây trang xác nhận đăng xuất của Keycloak khi không
>    có `id_token_hint` (dựa vào `prompt=login`). Khắc phục "tự log out + phải log
>    out mới đăng nhập lại được".
> 10. **Hợp đồng tên hàng đợi** — `@food-delivery/shared-messaging` nay có
>    `QUEUE_NAMES` (5 queue nghiệp vụ) + `ALL_QUEUE_NAMES` + `topologyFor()`; mọi
>    producer/consumer lấy tên queue mặc định từ hằng số này (một nguồn sự thật).
> 11. **Chat đúng theo vai trò** — backend list/read/send nay lọc theo cả
>    participant và `kind`: khách chỉ `SHIPPER_CUSTOMER`, nhà hàng chỉ
>    `SHIPPER_RESTAURANT` của `restaurant_id`, tài xế thấy cả hai; ChatPage mirror
>    đúng scope này trong từng app flavor.
>
> Package `@food-delivery/shared-messaging` tập trung envelope RMQ, **hợp đồng tên
> hàng đợi**, tên DLQ/retry, chính sách backoff và hợp đồng outbox.

## Mục lục

1. [Tổng quan & technology stack](#1-tổng-quan--technology-stack)
2. [Mô hình kiến trúc tổng thể](#2-mô-hình-kiến-trúc-tổng-thể)
3. [Phân tích cấu trúc thư mục toàn bộ dự án](#3-phân-tích-cấu-trúc-thư-mục-toàn-bộ-dự-án)
4. [Kiến trúc Microservices thể hiện như thế nào trong dự án](#4-kiến-trúc-microservices-thể-hiện-như-thế-nào-trong-dự-án)
5. [Cơ chế bất đồng bộ & xử lý event với Message Broker (RabbitMQ)](#5-cơ-chế-bất-đồng-bộ--xử-lý-event-với-message-broker-rabbitmq)
6. [Design Pattern của từng service (Saga, Outbox, CQRS, DDD, ...)](#6-design-pattern-của-từng-service)
7. [Vertical Slice Architecture (VSA)](#7-vertical-slice-architecture-vsa)
8. [Tổng kết: điểm mạnh & hạn chế đã biết](#8-tổng-kết-điểm-mạnh--hạn-chế-đã-biết)

---

## 1. Tổng quan & technology stack

FoodDelivery.Microservices là một nền tảng giao đồ ăn được xây dựng theo kiến trúc **microservices** trên một
**monorepo TypeScript**, áp dụng đồng thời ba trường phái thiết kế:

- **DDD (Domain-Driven Design)** — mô hình hóa từng *bounded context* bằng aggregate/entity giàu hành vi.
- **CQRS (Command Query Responsibility Segregation)** — tách rõ đường ghi (Command) và đường đọc (Query) qua `@nestjs/cqrs`.
- **VSA (Vertical Slice Architecture)** — tổ chức mã nguồn theo *use case* (lát cắt dọc) thay vì theo tầng kỹ thuật.

Các service giao tiếp với nhau theo **hai trục**:

- **Trục đồng bộ (HTTP, north-south + một số east-west):** trình duyệt → API Gateway → service; và một vài lời gọi nội bộ service-to-service.
- **Trục bất đồng bộ (event qua RabbitMQ):** các service phát/nhận *integration event* để phối hợp quy trình nghiệp vụ mà không gọi trực tiếp lẫn nhau.

| Hạng mục | Lựa chọn công nghệ |
| --- | --- |
| Runtime | Node.js ≥ 22 (dùng cơ chế type-stripping để import package `.ts` thô) |
| Quản lý package | pnpm 10.33.2 (qua Corepack) |
| Monorepo | Turborepo + pnpm workspaces (`apps/*`, `packages/*`) |
| Framework backend | NestJS 10 |
| Kiến trúc | DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice Architecture |
| CSDL quan hệ | PostgreSQL + Prisma (restaurant, order, chat, user-profile) |
| Cache / cart store | Redis (cart-service) qua `ioredis` |
| Message broker | RabbitMQ qua `@nestjs/microservices` (Transport.RMQ) + `amqplib`/`amqp-connection-manager` |
| Định danh / Auth | Keycloak (OIDC, realm `food-delivery`, Authorization Code + PKCE S256) |
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 + Zustand |
| Vận hành cục bộ | Docker Compose cho toàn bộ backend; Vite dev server cho frontend |

---

## 2. Mô hình kiến trúc tổng thể

### 2.1 Sơ đồ kiến trúc tổng thể (component diagram)

```mermaid
flowchart TB
    subgraph CLIENT["Tầng Client — Vite/React (apps/web), 4 flavor"]
        SYS["system :3000<br/>(admin)"]
        CUS["customer :3001"]
        RES["restaurant :3002"]
        SHI["shipper :3003"]
    end

    KC["Keycloak :8080<br/>OIDC realm food-delivery<br/>Authorization Code + PKCE"]

    subgraph EDGE["Tầng Edge"]
        GW["api-gateway :5000<br/>CORS · JWT/JWKS verify<br/>inject x-user-*"]
    end

    subgraph SVC["Tầng Microservices (NestJS)"]
        RSV["restaurant-service :5001<br/>DDD+CQRS, HTTP"]
        CSV["cart-service :5002<br/>HTTP, producer"]
        OSV["order-service :5003<br/>HYBRID HTTP+consumer<br/>(trung tâm saga)"]
        PSV["payment-service :5004<br/>HTTP, producer (VNPay)"]
        CHV["chat-service :5005<br/>HYBRID, consumer"]
        UPV["user-profile-service :5006<br/>HYBRID, consumer (read-model)"]
    end

    subgraph INFRA["Tầng hạ tầng dữ liệu"]
        RDB[("restaurant_db")]
        ODB[("order_db")]
        CDB[("chat_db")]
        UDB[("user_profile_db")]
        REDIS[("cart-redis")]
        MQ{{"RabbitMQ message-broker<br/>5 queue chính + DLQ/retry (25 queue)"}}
    end

    VNPAY["VNPay Sandbox<br/>(bên ngoài)"]

    SYS & CUS & RES & SHI -->|"OIDC PKCE"| KC
    SYS & CUS & RES & SHI -->|"HTTPS + Bearer JWT"| GW
    GW -->|"JWKS"| KC

    GW --> RSV & CSV & OSV & PSV & CHV & UPV

    CSV -.->|"GET menus (east-west, ACL)"| RSV
    OSV -.->|"POST /payments/vnpay (x-internal-api-key)"| PSV
    PSV <-.->|"return + IPN"| VNPAY

    RSV --- RDB
    OSV --- ODB
    CHV --- CDB
    UPV --- UDB
    CSV --- REDIS

    CSV ==>|"cart.checkout"| MQ
    PSV ==>|"payment.completed"| MQ
    MQ ==>|"cart.checkout / payment.completed"| OSV
    OSV ==>|"order.created / order.status.changed"| MQ
    OSV ==>|"delivery.assigned / order.closed"| MQ
    MQ ==>|"order.*"| UPV
    MQ ==>|"chat lifecycle"| CHV
```

Chú thích đường nét:
- **Nét liền** = HTTP đồng bộ qua gateway (north-south).
- **Nét đứt** = HTTP đồng bộ nội bộ (east-west) hoặc gọi bên ngoài.
- **Nét đậm (`==>`)** = luồng event bất đồng bộ qua RabbitMQ.

### 2.2 Các tầng kiến trúc

1. **Client tier** — một codebase React duy nhất (`apps/web`) build ra **4 "flavor"** (`system`, `customer`,
   `restaurant`, `shipper`) chọn bằng biến `VITE_APP_KIND`. Mỗi flavor chỉ mount route của vai trò tương ứng.
2. **Identity provider** — Keycloak là nguồn định danh duy nhất. Trình duyệt đăng nhập trực tiếp với Keycloak
   (Authorization Code + PKCE); access token (RS256) sau đó được gửi kèm mọi request tới gateway.
3. **Edge tier** — `api-gateway` là **cổng vào duy nhất** của trình duyệt: bật CORS (chỉ ở đây), xác thực JWT
   (tự fetch JWKS của Keycloak), và là **ranh giới tin cậy (trust boundary)** — gỡ bỏ mọi header `x-user-*`
   client gửi lên rồi *tự tiêm lại* `x-user-id/email/roles` từ token đã xác thực.
4. **Microservices tier** — **6 service nghiệp vụ** (restaurant, cart, order, payment, chat, user-profile),
   mỗi service là một *bounded context* độc lập. Cộng với `api-gateway` ở tầng Edge thì có **7 service backend
   NestJS** tổng cộng (xem giải thích "6 vs 7" ở mục 4.2).
5. **Data tier** — mỗi service sở hữu kho dữ liệu riêng (database-per-service); RabbitMQ là **xương sống bất đồng bộ**.

### 2.3 Nguyên tắc thiết kế xuyên suốt (rút ra từ code)

- **Một cổng vào duy nhất + trust boundary tại gateway.** Downstream service *không* tự xác thực JWT — chúng tin
  tưởng header `x-user-id`/`x-user-roles` do gateway tiêm (xác nhận trong `current-user-id.decorator.ts` của từng service).
- **Tiền tệ là số nguyên minor-unit (VND).** Mọi trường `*Minor` là số nguyên VND để tránh lỗi dấu phẩy động;
  quy ước này được khai báo một lần trong `packages/shared-events` và kế thừa khắp hệ thống.
- **Tổng tiền do server tính.** Client không bao giờ được tin về giá/tổng tiền — `cart-service` lấy giá *authoritative*
  từ `restaurant-service`, `order-service` *tính lại* tổng và đối chiếu với `expectedTotalMinor` trong event.
- **Service không gọi trực tiếp nhau cho nghiệp vụ chính** — chúng phối hợp qua event (xem mục 5–6). Trích dẫn rõ
  trong code: `apps/cart-service/.../checkout-cart.handler.ts` — *"the event is the only coupling"*.

---

## 3. Phân tích cấu trúc thư mục toàn bộ dự án

### 3.1 Monorepo: Turborepo + pnpm workspaces

`pnpm-workspace.yaml` định nghĩa hai tầng workspace:

```yaml
packages:
  - "apps/*"       # các đơn vị triển khai (deployable)
  - "packages/*"   # thư viện dùng chung (shared libraries)
```

Cây thư mục gốc (đã lược bỏ `node_modules`, `dist`, `.turbo`):

```
FoodDelivery.Microservices/
├── apps/
│   ├── api-gateway/            # Edge reverse-proxy (KHÔNG có domain/Prisma/RMQ)
│   ├── restaurant-service/     # DDD+CQRS, Prisma, HTTP thuần
│   ├── cart-service/           # DDD+CQRS, Redis, RMQ producer
│   ├── order-service/          # DDD+CQRS, Prisma, RMQ HYBRID (trung tâm saga)
│   ├── payment-service/        # CQRS, VNPay, RMQ producer (stateless)
│   ├── chat-service/           # CQRS, Prisma, RMQ HYBRID (consumer)
│   ├── user-profile-service/   # CQRS, Prisma, RMQ HYBRID (read-model consumer)
│   └── web/                    # Vite/React SPA, 4 flavor
├── packages/
│   ├── shared-events/          # Hợp đồng event (integration event contracts)
│   └── shared-types/           # Enum/Type dùng chung (OrderStatus, PaymentMethod, LineItem, ...)
├── config/
│   └── keycloak/               # food-delivery-realm.json (import vào Keycloak)
├── docker-compose.yml          # 15 service hạ tầng + ứng dụng
├── turbo.json                  # graph task build/dev/lint/test/db:*
├── pnpm-workspace.yaml
├── package.json                # scripts ủy quyền cho turbo + docker:*
├── CONTEXT.md / README.md / PLAN.md / CLAUDE.md
```

**`turbo.json`** điều phối các task có quan hệ phụ thuộc topo:
- `build` → `dependsOn: ["^build"]` (build package phụ thuộc trước), cache `dist/**`.
- `dev` → `cache:false, persistent:true`.
- `db:generate` / `db:migrate` → không cache (Prisma).
- Root chạy `build`/`lint` với `--concurrency=1` (tuần tự) **có chủ đích**, để các lệnh `prisma generate`
  không "đạp" lên client `@prisma/client` dùng chung trên host.

### 3.2 Đồ thị phụ thuộc giữa các workspace

```mermaid
flowchart BT
    ST["@food-delivery/shared-types<br/>(lá — không phụ thuộc workspace)"]
    SE["@food-delivery/shared-events<br/>(phụ thuộc shared-types)"]
    ST --> SE

    SE --> CART["cart-service"]
    SE --> ORDER["order-service"]
    SE --> CHAT["chat-service"]
    SE --> UP["user-profile-service"]
    SE --> REST["restaurant-service"]
    SE --> PAY["payment-service"]

    ST --> CART
    ST --> ORDER
    ST --> CHAT
    ST --> UP
    ST --> REST

    GW["api-gateway<br/>(không phụ thuộc package nào)"]
    WEB["web<br/>(không import package — tự 'mirror' hằng số)"]
```

Ghi chú quan trọng:
- Mọi phụ thuộc dùng giao thức `workspace:*`; vì `main/types/exports` trỏ thẳng vào `src/index.ts`, các service
  **biên dịch trực tiếp trên *source*** của package dùng chung (không cần build artifact). Đây là lý do các package
  dùng "const-object-as-enum" thay vì `enum` thật (xem 3.4).
- `payment-service` chỉ phụ thuộc `shared-events` (nó chỉ cần `PaymentCompletedEvent` + `EVENT_PATTERNS`).
- `api-gateway` và `web` **không** phụ thuộc package nào. Đặc biệt, `web` *sao chép thủ công* các hằng số
  `EVENT_PATTERNS`/tên hàng đợi trong `apps/web/src/lib/constants.ts` — đây là một điểm "phá vỡ single source of truth"
  đáng lưu ý (xem 8).

### 3.3 Cấu trúc bên trong một service điển hình (ví dụ `order-service`)

Mỗi service backend (trừ gateway) tuân theo cùng một bố cục **DDD + CQRS + VSA + Ports-and-Adapters**:

```
apps/order-service/src/
├── main.ts                     # Bootstrap: HTTP + (nếu hybrid) connectMicroservice RMQ
├── app.module.ts               # Composition root (ConfigModule, PrismaModule, feature modules)
├── domain/                     # TẦNG DOMAIN — thuần TS, KHÔNG import NestJS/Prisma
│   ├── order/
│   │   ├── order.entity.ts     # Aggregate root (state machine, invariants)
│   │   ├── order-item.ts       # Value object (immutable, tự kiểm bất biến)
│   │   └── order.repository.ts # PORT (abstract class kiêm DI token)
│   ├── payment/payment.client.ts  # PORT cho lời gọi VNPay nội bộ
│   └── shared/domain.error.ts  # DomainError + InvariantViolationError + IllegalStateTransitionError
├── features/                   # TẦNG ỨNG DỤNG — VERTICAL SLICES (1 thư mục = 1 use case)
│   └── orders/
│       ├── process-checkout/           # consumer cart.checkout (controller+command+handler)
│       ├── process-payment-completed/  # consumer payment.completed
│       ├── update-status/              # HTTP PATCH trạng thái + handoff
│       ├── assign-delivery/            # HTTP PATCH gán shipper
│       ├── get-order/ get-orders/      # các slice đọc (Query)
│       ├── list-orders-by-restaurant/ list-deliveries/
│       ├── order-board.view.ts         # read-model projection dùng chung trong feature
│       ├── order-profile-events.ts     # builder cho integration event
│       └── orders.module.ts            # DI wiring toàn feature
├── infrastructure/             # TẦNG HẠ TẦNG — ADAPTERS hiện thực hóa các PORT
│   ├── persistence/            # PrismaOrderRepository + OrderMapper (data mapper)
│   ├── messaging/              # 2 ClientProxy publisher (chat_lifecycle, user_profile)
│   ├── payment/                # HttpPaymentClient (ACL tới payment-service)
│   └── prisma/                 # PrismaService (vòng đời + retry connect)
├── common/                     # Cross-cutting: filters, identity decorators, util
└── health/                     # GET /health (liveness)
prisma/
├── schema.prisma               # Order, OrderItem, ProcessedEvent
└── migrations/                 # 4 migration SQL
```

Ba tầng tạo thành **kiến trúc hexagonal (ports & adapters)**:

```mermaid
flowchart LR
    subgraph APP["features/ (Application — CQRS handlers)"]
        H["CommandHandler / QueryHandler"]
    end
    subgraph DOM["domain/ (thuần TS)"]
        AGG["Aggregate + Value Object"]
        PORT["Repository PORT (abstract)"]
    end
    subgraph INF["infrastructure/ (Adapters)"]
        PRISMA["PrismaOrderRepository"]
        MAP["OrderMapper (Data Mapper)"]
        PUB["RMQ Publisher"]
        ACL["HttpPaymentClient (ACL)"]
    end
    H --> AGG
    H --> PORT
    PORT -. "useClass (DI inversion)" .-> PRISMA
    PRISMA --> MAP
    H --> PUB
    H --> ACL
```

> **Lưu ý mức độ tuân thủ:** `restaurant-service` và `cart-service` tuân thủ hexagonal *chặt nhất*
> (domain + port + adapter đầy đủ). `order-service` tuân thủ phần lớn nhưng **bị xói mòn một phần**:
> đường đọc và hai handler ghi (`assign-delivery`, đường handoff trong `update-status`) **bỏ qua** aggregate/port
> để gọi thẳng `PrismaService` (`updateMany`/`$transaction`). `chat-service`, `payment-service`,
> `user-profile-service` *không* có tầng domain/port — handler phụ thuộc trực tiếp vào `PrismaService`/service cụ thể.

### 3.4 Hai thư viện dùng chung (`packages/`)

**`packages/shared-types/src/index.ts`** — "ngôn ngữ chung" (ubiquitous language) của hệ thống, *không* phụ thuộc framework:

| Symbol | Kiểu | Giá trị |
| --- | --- | --- |
| `OrderStatus` | const + union | `PENDING, COOKING, DELIVERING, COMPLETED, CANCELLED` |
| `PaymentMethod` | const + union | `COD, VNPAY` |
| `ChatConversationKind` | const + union | `SHIPPER_CUSTOMER, SHIPPER_RESTAURANT` |
| `ChatParticipantRole` | const + union | `CUSTOMER, RESTAURANT, SHIPPER` |
| `ChatConversationStatus` | const + union | `OPEN, CLOSED` |
| `LineItem` | interface | `menuItemId, name, unitMinor, quantity` |

Mỗi "enum" được khai báo dạng **const object + union type cùng tên** (không dùng `enum` thật) vì các package được
nạp dưới dạng *`.ts` thô* qua bộ type-stripping của Node 22 — `enum` thật cần sinh mã nên không hợp lệ.

**`packages/shared-events/src/index.ts`** — hợp đồng integration event (chi tiết ở mục 5).

---

## 4. Kiến trúc Microservices thể hiện như thế nào trong dự án

Dự án thể hiện đầy đủ các đặc trưng "sách giáo khoa" của microservices:

### 4.1 Bounded context + Database-per-service (mỗi service một CSDL riêng)

Không có CSDL dùng chung. Mỗi *bounded context* sở hữu kho dữ liệu **vật lý riêng biệt** (container, image, volume,
cổng host khác nhau):

| Service (bounded context) | Kho dữ liệu | Bảng/Aggregate chính |
| --- | --- | --- |
| restaurant-service | `restaurant_db` (Postgres) | Restaurant → Menu → MenuItem |
| order-service | `order_db` (Postgres) | Order, OrderItem, **ProcessedEvent** |
| chat-service | `chat_db` (Postgres) | Conversation, ChatMessage |
| user-profile-service | `user_profile_db` (Postgres) | UserProfile, UserOrderSnapshot, **ProcessedEvent** |
| cart-service | `cart-redis` (Redis) | key `food_delivery:cart:{userId}` (SETEX, TTL 24h) |
| payment-service | *không có* (stateless) | — |

Điều này đảm bảo **service tự trị về dữ liệu**: một service không bao giờ ghi vào bảng của service khác. Ví dụ
`user-profile-service` *không* đọc `order_db` — nó tự dựng **read-model** riêng (`UserOrderSnapshot`) từ event.

### 4.2 Bảng dịch vụ & cổng (service topology)

| Service | Cổng host | Loại app | Vai trò |
| --- | ---: | --- | --- |
| `api-gateway` | 5000 | HTTP edge (reverse proxy) | CORS, xác thực JWT, định tuyến, tiêm `x-user-*` |
| `restaurant-service` | 5001 | HTTP thuần | Catalog nhà hàng/menu/món |
| `cart-service` | 5002 | HTTP + **RMQ producer** | Giỏ hàng Redis + phát `cart.checkout` |
| `order-service` | 5003 | **HYBRID** HTTP + **2 RMQ consumer** | Đơn hàng — trung tâm saga |
| `payment-service` | 5004 | HTTP + **RMQ producer** | VNPay URL/IPN + phát `payment.completed` |
| `chat-service` | 5005 | **HYBRID** HTTP + **RMQ consumer** | Hội thoại theo đơn |
| `user-profile-service` | 5006 | **HYBRID** HTTP + **RMQ consumer** | Read-model hồ sơ/lịch sử đơn |
| `keycloak` | 8080 | Identity provider | OIDC realm `food-delivery` |
| `message-broker` | 5673 / 15673 | RabbitMQ | AMQP + Management UI |
| 4× Postgres + Redis | 5431/5532/5632/5732, 6380 | Data stores | database-per-service |

> **Vì sao có lúc nói "6 service", lúc "7 service"?** Đây là cùng một hệ thống,
> chỉ khác cách đếm:
> - **6 service nghiệp vụ (domain microservices):** restaurant, cart, order,
>   payment, chat, user-profile. Mỗi cái sở hữu một *bounded context* + kho dữ liệu
>   riêng và là một microservice đúng nghĩa.
> - **+1 = `api-gateway`:** nếu tính cả Gateway thì có **7 service backend NestJS**
>   được build/triển khai. Gateway **không** phải domain microservice — nó là
>   **service biên (edge / API Gateway)**: không có database, không CQRS/domain,
>   nhiệm vụ là CORS, xác thực JWT, định tuyến reverse-proxy và *trust boundary*
>   (tiêm `x-user-*` / `x-restaurant-id`). Vì nó vẫn là một tiến trình NestJS độc
>   lập, có `Dockerfile` + healthcheck riêng, nên khi đếm "số service phải chạy"
>   thì nó là service thứ 7.
> - **Keycloak, RabbitMQ, Postgres×4, Redis** là **hạ tầng** (mua sẵn/third-party),
>   không tính vào "service của dự án".
>
> Tóm lại: **6 domain microservices + 1 edge gateway = 7 service NestJS**, chạy
> trên nền hạ tầng dùng chung.

### 4.3 API Gateway pattern + Trust boundary

`api-gateway` là một **reverse proxy** dựa trên `http-proxy-middleware`. Bố cục an ninh đáng chú ý:

- Khởi động với `bodyParser:false` để **stream** nguyên vẹn body POST/PUT xuống downstream.
- **Pipeline middleware (chain of responsibility):** xác thực JWT chạy *trước*, proxy chạy *sau* — nên `req.user`
  đã có sẵn khi tiêm header.
- **Trust boundary (`proxy.factory.ts`):** trong `on.proxyReq`, *xóa toàn bộ* `x-user-*` **và `x-restaurant-id`** do
  client gửi (chống giả mạo), rồi *tiêm lại* từ token đã xác thực. Có cả `safeHeaderValue` chống CRLF header injection.
- **Xác thực token kép:** dev HS256 (qua `JwtService`) + Keycloak RS256 (qua JWKS cache TTL 5 phút), ghim thuật toán
  `RS256`, ghim `issuer`, và kiểm `azp == client_id` để chống tấn công nhầm thuật toán (alg confusion).
- **Claim quyền sở hữu nhà hàng:** gateway trích claim `restaurant_id` (map từ user-attribute `restaurantId` trong
  Keycloak) và tiêm xuống dưới dạng header tin cậy `x-restaurant-id`. Đây là *nền* cho phân quyền theo tài nguyên
  (per-resource), không chỉ theo vai trò.
- **Phân quyền:** `GET /api/v1/restaurants/**` công khai (duyệt menu); cart/orders/chats/users + **mọi thao tác ghi**
  của restaurant yêu cầu token hợp lệ; route VNPay callback (return/IPN) để công khai cho VNPay gọi. Tầng *resource
  ownership* (nhà hàng nào sửa được đơn/menu nào) được **service downstream** thực thi dựa trên `x-restaurant-id` (mục 6.5).

### 4.4 Service discovery & cấu hình (trong Docker)

Toàn bộ container nằm trên mạng bridge `food-delivery-net`; mỗi container phân giải peer qua **tên service** của Compose
(DNS nội bộ của Docker), *không bao giờ* dùng `localhost` cho lời gọi liên service. Ví dụ:

- DB: `postgresql://...@order-db:5432/order_db` (cổng nội bộ 5432, không phải cổng host).
- Redis: `REDIS_HOST: cart-redis`.
- RabbitMQ: `RABBITMQ_URL: amqp://guest:guest@message-broker:5672`.
- HTTP nội bộ: cart → `http://restaurant-service:5001`, order → `http://payment-service:5004`.

**Chi tiết "split-horizon" của Keycloak:** gateway giữ *hai* URL Keycloak — `KEYCLOAK_ISSUER` dùng `localhost:8080`
(khớp claim `iss` mà trình duyệt nhận) còn `KEYCLOAK_JWKS_URI` dùng `keycloak:8080` (URL nội bộ để gateway fetch khóa).

### 4.5 Khả năng phục hồi khi khởi động (orchestration)

`docker-compose.yml` định nghĩa healthcheck và `depends_on: service_healthy` tạo thành cây phụ thuộc khởi động sạch:

```
Postgres×4 + Redis + RabbitMQ + Keycloak  →  payment-service
   →  order-service / restaurant-service  →  cart-service
   →  (chat-service, user-profile-service song song)  →  api-gateway (cuối cùng)
```

Mỗi image Prisma chạy entrypoint `prisma migrate deploy` trước khi `node dist/main.js`; riêng `restaurant-service`
còn chạy `node prisma/seed.js` (seed idempotent bằng UUID cố định). Việc container hóa **xuất phát từ Prisma**:
trong monorepo pnpm trên host, lệnh `prisma generate` của service này có thể đè client của service khác — Docker cấp
cho mỗi service một client/engine sinh riêng.

---

## 5. Cơ chế bất đồng bộ & xử lý event với Message Broker (RabbitMQ)

### 5.1 Mô hình NestJS RMQ: "một hàng đợi mang nhiều routing key"

Toàn bộ messaging dùng `@nestjs/microservices` với `Transport.RMQ` (nền `amqplib` + `amqp-connection-manager` để tự
reconnect). Đặc điểm cốt lõi:

- **Producer**: **không còn** dùng `ClientProxy.emit` non-confirm. Mọi producer publish qua `RabbitGateway` — một
  `ChannelWrapper` trên **kênh publisher-confirm** (`amqp-connection-manager`), gói payload trong envelope chuẩn
  `{pattern, data}` (`rmqEnvelope` của `shared-messaging`) để tương thích byte-for-byte với consumer NestJS. `publish()`
  chỉ resolve khi broker **đã xác nhận nhận bền** (hoặc timeout → ném lỗi). `order-service`/`restaurant-service` không
  publish trực tiếp trong handler nữa mà ghi **outbox**, để `OutboxRelay` publish (cũng confirm).
- **Consumer (hybrid app)**: trong `main.ts` gọi `app.connectMicroservice({transport:RMQ, options:{queue, noAck:false, prefetchCount:1}})`
  rồi `app.startAllMicroservices()`; handler đánh dấu bằng `@EventPattern(routingKey)` và bọc trong `consumeWithRetry`
  (ack khi thành công; lỗi tạm thời → đẩy sang hàng `*.retry.<ttl>ms`; poison/hết lượt → `*.dlq`).
- Một **hàng đợi** có thể chở **nhiều routing key**; consumer phân nhánh theo `@EventPattern`. Vì vậy
  `chat_lifecycle_queue` chở cả `delivery.assigned` + `order.closed`, và `user_profile_queue` chở cả `order.created` + `order.status.changed`.

### 5.2 Hai hợp đồng dùng chung: routing key + tên hàng đợi

Messaging dựa trên **hai hợp đồng** trong `packages/`:

- **`shared-events` → `EVENT_PATTERNS` (7 routing key):** định nghĩa *routing key* của từng integration event (khác với
  *tên hàng đợi*). Đây là khoá khớp với `@EventPattern(...)` ở consumer.
- **`shared-messaging` → `QUEUE_NAMES` (5 hàng đợi nghiệp vụ):** **hợp đồng tên hàng đợi** — một nguồn sự thật cho tên
  của 5 queue chính, kèm câu mô tả producer → consumer. Mọi service lấy tên queue *mặc định* từ hằng số này (vẫn cho
  override qua biến môi trường `RABBITMQ_*_QUEUE`). Các hàng đợi DLQ/retry **được suy ra** từ tên chính qua
  `dlqName()` / `retryQueuesFor()` (và `topologyFor()` trả về cả cụm `{main, dlq, retries}`), nên thêm một queue mới
  chỉ cần thêm một dòng vào `QUEUE_NAMES`.

Bảng ánh xạ routing key ↔ tên hàng đợi (`QUEUE_NAMES`):

| Hằng số | Routing key | Hàng đợi vật lý | Producer → Consumer |
| --- | --- | --- | --- |
| `CART_CHECKOUT` | `cart.checkout` | `cart_checkout_queue` | cart → order |
| `PAYMENT_COMPLETED` | `payment.completed` | `payment_completed_queue` | payment → order |
| `ORDER_CREATED` | `order.created` | `user_profile_queue` | order → user-profile |
| `ORDER_STATUS_CHANGED` | `order.status.changed` | `user_profile_queue` | order → user-profile |
| `DELIVERY_ASSIGNED` | `delivery.assigned` | `chat_lifecycle_queue` | order → chat |
| `ORDER_CLOSED` | `order.closed` | `chat_lifecycle_queue` | order → chat |
| `MENU_ITEM_UPDATED` | `menu.item.updated` | `menu_item_updated_queue` | restaurant → cart |

`MenuItemUpdatedEvent` được nối dây đầy đủ: `restaurant-service` phát qua outbox khi đổi giá/tình trạng món;
`cart-service` (HYBRID) tiêu thụ `menu_item_updated_queue` để cập nhật giá hoặc gỡ món hết hàng khỏi các giỏ liên quan
(quét `userId` bằng Redis SCAN).

### 5.3 Bảng cạnh producer → queue → consumer (đã xác minh từ code)

| # | Producer (đường publish) | Event / routing key | Queue | Consumer (file) | Điều kiện kích hoạt |
| --- | --- | --- | --- | --- | --- |
| ① | cart-service `cart-event.publisher.ts` (confirm) | `cart.checkout` | `cart_checkout_queue` | order `process-checkout.controller.ts` | `POST /cart/checkout` |
| ② | order **Outbox** (`order-outbox.factory.ts` → `OutboxRelay`) | `order.created` | `user_profile_queue` | user-profile `sync-order-snapshot.controller.ts` | Sau khi đơn được tạo |
| ③ | payment-service `payment-event.publisher.ts` (confirm) | `payment.completed` | `payment_completed_queue` | order `process-payment-completed.controller.ts` | VNPay IPN **hoặc** URL return thành công |
| ④ | order **Outbox** → `OutboxRelay` | `order.status.changed` | `user_profile_queue` | user-profile `sync-order-snapshot.controller.ts` | Mọi lần đổi trạng thái |
| ⑤ | order **Outbox** → `OutboxRelay` | `delivery.assigned` | `chat_lifecycle_queue` | chat `open-delivery-chats.controller.ts` | `PATCH /orders/:id/assignment` |
| ⑥ | order **Outbox** → `OutboxRelay` | `order.closed` | `chat_lifecycle_queue` | chat `close-order-chats.controller.ts` | Đơn về trạng thái cuối (COMPLETED/CANCELLED) |
| ⑦ | restaurant **Outbox** (`restaurant-outbox.factory.ts` → `OutboxRelay`) | `menu.item.updated` | `menu_item_updated_queue` | cart `apply-menu-item-update.controller.ts` | Đổi giá / tình trạng món |

`order-service` là **trung tâm**: tiêu thụ 2 event (`cart.checkout`, `payment.completed`) và phát ra 4 event (qua outbox).
Các publisher best-effort cũ (`order-profile-event.publisher.ts`, `order-chat-event.publisher.ts`) **đã bị xoá** —
thay bằng outbox factory + relay.

### 5.4 Sơ đồ luồng event tổng thể

```mermaid
flowchart LR
    CART["cart-service"] -->|"cart.checkout"| Q1[["cart_checkout_queue"]]
    Q1 --> ORDER["order-service"]

    PAY["payment-service"] -->|"payment.completed"| Q2[["payment_completed_queue"]]
    Q2 --> ORDER

    ORDER -->|"order.created"| Q3[["user_profile_queue"]]
    ORDER -->|"order.status.changed"| Q3
    Q3 --> UP["user-profile-service<br/>(read-model)"]

    ORDER -->|"delivery.assigned"| Q4[["chat_lifecycle_queue"]]
    ORDER -->|"order.closed"| Q4
    Q4 --> CHAT["chat-service"]

    REST["restaurant-service"] -->|"menu.item.updated"| Q5[["menu_item_updated_queue"]]
    Q5 --> CART2["cart-service (HYBRID)<br/>cập nhật giá / gỡ món hết hàng"]
```

> Mỗi queue ở trên còn kèm `<queue>.dlq` + 3 hàng `<queue>.retry.{10000,30000,120000}ms`
> (không vẽ để gọn) — tổng cộng 25 queue. `order`/`restaurant` publish qua **outbox relay**,
> `cart`/`payment` publish trực tiếp — cả hai đường đều dùng kênh **publisher-confirm**.

### 5.5 Sequence diagram — luồng đặt hàng COD

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant G as api-gateway
    participant C as cart-service
    participant MQ as RabbitMQ
    participant O as order-service
    participant U as user-profile-service

    B->>G: POST /api/v1/cart/checkout {COD}
    G->>C: proxy + x-user-id
    C->>C: load cart (Redis), mint cartId + eventId
    C-)MQ: emit cart.checkout (cart_checkout_queue)
    C->>C: best-effort DEL cart (Redis)
    C-->>B: 202 Accepted {cartId, status: CHECKOUT_INITIATED}

    MQ-)O: deliver cart.checkout
    O->>O: hasProcessedEvent(eventId)? (dedup)
    O->>O: Order.createFromCheckout() → changeStatus(COOKING)
    O->>O: $transaction: INSERT ProcessedEvent + Order (cartId UNIQUE)
    O-)MQ: emit order.created (status COOKING)
    O-)MQ: channel.ack(cart.checkout)

    MQ-)U: deliver order.created
    U->>U: $transaction: ProcessedEvent + upsert UserProfile + UserOrderSnapshot
    U-)MQ: channel.ack

    Note over B,O: Frontend poll GET /orders?cartId=... để lấy orderId<br/>(checkout bất đồng bộ nên không trả orderId ngay)
```

### 5.6 Sequence diagram — luồng thanh toán VNPAY

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant G as api-gateway
    participant C as cart-service
    participant MQ as RabbitMQ
    participant O as order-service
    participant P as payment-service
    participant V as VNPay Sandbox
    participant U as user-profile-service

    B->>G: POST /cart/checkout {VNPAY}
    G->>C: proxy
    C-)MQ: emit cart.checkout
    C-->>B: 202 {cartId}

    MQ-)O: deliver cart.checkout
    O->>P: POST /api/v1/payments/vnpay (x-internal-api-key)  [HTTP đồng bộ]
    P->>P: VnpayService.createPaymentUrl (HMAC-SHA512)
    P-->>O: {paymentUrl}
    O->>O: order.attachPaymentUrl → $transaction lưu Order (PENDING)
    O-)MQ: emit order.created (PENDING)
    O-)MQ: ack cart.checkout

    B->>G: poll GET /orders/:id → đọc paymentUrl
    B->>V: redirect tới VNPay, người dùng thanh toán

    par Đường RETURN (trình duyệt) — luôn chạy, quan trọng khi local
        V-->>B: 302 redirect tới vnp_ReturnUrl
        B->>P: GET /payments/vnpay/return (qua gateway)
        P->>P: verifySignature; nếu success → HandleVnpayIpnCommand
        P-)MQ: publish payment.completed (confirm, IDEMPOTENT)
        P-->>B: 302 về SPA ?paymentStatus=success
    and Đường IPN (server-to-server) — nguồn chính khi deploy
        V->>P: GET /payments/vnpay/ipn
        P->>P: verifyIpn (HMAC + ResponseCode/TransactionStatus==00)
        P-)MQ: publish payment.completed (confirm, IDEMPOTENT)
        P-->>V: RspCode 00
    end

    MQ-)O: deliver payment.completed (lần nào tới TRƯỚC sẽ xử lý)
    O->>O: guard: order tồn tại + amount khớp + status==PENDING
    O->>O: changeStatus(COOKING) → save (lần thứ 2 thấy status≠PENDING → no-op)
    O-)MQ: emit order.status.changed (PENDING→COOKING) qua outbox
    MQ-)U: deliver order.status.changed → upsert snapshot
    B->>G: poll GET /orders/:id → COOKING + nhãn "Đã thanh toán"
```

Điểm mấu chốt (đã đổi so với bản 2026-06-25): đơn VNPay được hoàn tất bằng event `payment.completed`, phát từ **cả
hai** đường — IPN (server-to-server, nguồn chính khi deploy có domain công khai) **và** URL return (trình duyệt quay
về, đã verify chữ ký HMAC). Cả hai dùng chung `HandleVnpayIpnCommand` và **idempotent** (order-service no-op nếu đơn đã
rời `PENDING`), nên lần tới trước thắng, lần sau là no-op — không bao giờ xử lý hai lần. Việc bổ sung đường return là
*bắt buộc cho môi trường local* (VNPay không gọi được IPN vào `localhost`) và là *lưới an toàn* khi deploy. Tham số
`vnp_ExpireDate` của URL được căn 10 phút khớp `ORDER_PAYMENT_TIMEOUT_MS` để tránh đua với sweep tự huỷ.

### 5.7 Cơ chế tin cậy đã hiện thực (verified)

- **Manual ACK ở mọi consumer** (`noAck:false`): tin nhắn chỉ bị gỡ khỏi queue *sau khi* transaction DB commit → giao
  hàng **ít nhất một lần (at-least-once)**.
- **Idempotency bằng "sổ cái" `ProcessedEvent`** ghi *trong cùng transaction* với nghiệp vụ:
  - `order-service`: `$transaction` chèn `ProcessedEvent(eventId)` **+** `Order` (với `cartId` UNIQUE) → *hai lớp*
    chống trùng; va chạm `P2002` ⇒ `created:false`. Có thêm fast-path `hasProcessedEvent`.
  - `user-profile-service`: cùng mẫu — `ProcessedEvent` + upsert `UserOrderSnapshot` (khóa `orderId`) trong một transaction.
  - `chat-service`: idempotency **theo cấu trúc** (không cần sổ cái) — `upsert` trên `@@unique([orderId, kind])` cho open,
    `updateMany WHERE status=OPEN` cho close → tự nhiên idempotent.
  - `process-payment-completed`: idempotency bằng **guard trạng thái** (chỉ hành động nếu `status===PENDING`).
- **Phân loại lỗi transient vs poison + DLQ/retry-backoff** (`consumeWithRetry`): mọi consumer phân biệt theo *mã lỗi
  Prisma* (`TRANSIENT_DB_CODES = P1001/P1002/P1008/P1017/P2024` + lỗi init/panic + `ServiceUnavailableException`).
  Thành công → `ack`. Lỗi transient & chưa hết lượt → **re-publish sang `<queue>.retry.<ttl>ms`** (TTL 10s→30s→120s,
  dead-letter ngược về queue chính) rồi `ack` — backoff tăng dần thay cho requeue vòng chặt. Poison **hoặc** hết
  `MAX_DELIVERY_ATTEMPTS` (5) → **đẩy vào `<queue>.dlq`** kèm header `x-death-reason` (không drop âm thầm). Chỉ khi
  broker không với tới lúc đang định tuyến lỗi mới `nack(requeue)`.
- **Publisher Confirms:** mọi publish (relay outbox + cart + payment) qua `RabbitGateway.publish()` trên kênh confirm,
  có timeout `RABBITMQ_PUBLISH_TIMEOUT_MS`; resolve = broker đã nhận bền. Thất bại → ném 503 (đường HTTP) hoặc giữ row
  outbox `PENDING` để relay thử lại (đường outbox).
- **Độ bền:** queue `durable:true` + message `persistent` + outbox row bền trong DB sống sót qua việc broker/tiến trình restart.

### 5.8 Cách lấp "dual-write" bằng Transactional Outbox (đã hiện thực)

> Bản nháp 2026-06-25 từng liệt kê đây là *khoảng trống*. Hiện tại đã **hiện thực đầy đủ** ở `order-service` +
> `restaurant-service` (kiểm chứng runtime ở Phụ lục: bảng `OutboxMessage` chuyển `PENDING → PUBLISHED`).

**Vấn đề dual-write** mà Outbox giải: producer phải cập nhật hai hệ thống không thể commit nguyên tử cùng nhau —
*database* và *broker*. Nếu publish "best-effort sau commit" và tiến trình chết giữa "commit DB" và "emit", đơn tồn tại
trong `order_db` nhưng `order.created` không bao giờ tới `user-profile-service` → lịch sử đơn của khách thiếu vĩnh viễn.
Sổ cái `ProcessedEvent` chỉ chống **trùng lặp**, không cứu được hướng **mất tin nhắn**.

**Cách hiện thực:**
- Bảng `OutboxMessage(id, eventId, eventName, queue, payload, status, attempts, lastError, availableAt, publishedAt)` +
  enum `OutboxStatus(PENDING|PUBLISHED|FAILED)` trong `schema.prisma` của order + restaurant.
- Handler ghi event row **trong cùng `$transaction`** với thay đổi nghiệp vụ (`createForEvent` / `save(order, outbox[])`).
  Hoặc cả hai cùng commit, hoặc cùng rollback — không còn cửa sổ mất mát.
- `OutboxRelay` (worker poll theo `OUTBOX_POLL_INTERVAL_MS`) đọc các row `PENDING`, publish qua kênh **confirm**, rồi
  đánh dấu `PUBLISHED`; lỗi → tăng `attempts` + backoff, quá `OUTBOX_MAX_ATTEMPTS` → `FAILED`. `eventId` ổn định nên
  redelivery vẫn được consumer dedupe.

```mermaid
flowchart TB
    subgraph T["Một thao tác nghiệp vụ (1 transaction DB)"]
        A["INSERT/UPDATE bản ghi nghiệp vụ"]
        O["INSERT OutboxMessage(status=PENDING)"]
    end
    A --- O
    T -->|"COMMIT nguyên tử"| DB[("DB")]
    RELAY["OutboxRelay (poll)"] -->|"đọc PENDING"| DB
    RELAY -->|"publish (confirm)"| MQ{{"RabbitMQ"}}
    RELAY -->|"OK → status=PUBLISHED"| DB
    classDef fix fill:#e6ffe6,stroke:#2e7d32
    class O,RELAY fix
```

> `payment-service` (stateless, không DB) **không** dùng outbox — nó dựa vào cơ chế retry IPN của VNPay + URL return
> (cũng publish, confirm) + idempotency phía order-service; `cart-service` publish `cart.checkout` trực tiếp (confirm)
> rồi mới xoá giỏ Redis (lỗi xoá bị nuốt để tránh tạo đơn trùng).

---

## 6. Design Pattern của từng service

### 6.1 Ma trận pattern toàn hệ thống

Ký hiệu: ✅ có · ❌ không · ➖ không áp dụng · ⚠ một phần.

| Pattern | gateway | restaurant | cart | order | payment | chat | user-profile |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| CQRS (`@nestjs/cqrs`) | ❌ | ✅ | ✅ | ✅ | ⚠ (chỉ Command) | ✅ | ✅ |
| DDD Aggregate/Entity (giàu) | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Value Object | ❌ | ❌ | ✅ (CartItem) | ✅ (OrderItem) | ❌ | ❌ | ❌ |
| Repository Port + Adapter | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Data Mapper | ➖ | ✅ | ✅ | ✅ | ❌ | ⚠ | ✅ |
| Ports & Adapters (hexagonal) | ❌ | ✅ | ✅ | ⚠ | ❌ | ❌ | ❌ |
| Anti-Corruption Layer (HTTP client) | ⚠ (proxy) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Idempotency (ProcessedEvent) | ➖ | ❌ | ➖ | ✅ | ❌ | ⚠ (cấu trúc) | ✅ |
| Saga — *choreography participant* | ❌ | ✅ | ✅ | ✅ (hub) | ✅ | ✅ | ✅ |
| Saga *orchestrator* | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Saga *compensation* (timeout sweep) | ❌ | ❌ | ❌ | ✅ | ➖ | ➖ | ➖ |
| **Transactional Outbox** | ❌ | ✅ | ❌ | ✅ | ➖ | ➖ | ➖ |
| Publisher Confirms | ❌ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ |
| DLQ + retry-backoff | ❌ | ➖ | ✅ | ✅ | ➖ | ✅ | ✅ |
| Optimistic concurrency (`version`) | ➖ | ❌ | ➖ | ✅ | ❌ | ❌ | ❌ |
| Resource-ownership authz (`x-restaurant-id`) | ✅ (tiêm) | ✅ | ➖ | ✅ | ➖ | ✅ | ➖ |
| Manual ACK/NACK (consumer) | ➖ | ➖ | ✅ | ✅ | ➖ | ✅ | ✅ |
| DTO Validation (class-validator) | ⚠ (thủ công) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Trust boundary / header identity | ✅ (tiêm) | ✅ | ✅ | ✅ | ⚠ (api-key) | ✅ | ✅ |

### 6.2 Phân tích Saga (Choreography, không Orchestration)

**Đây là saga kiểu CHOREOGRAPHY** — bằng chứng từ code:

- **Không có service điều phối (orchestrator), không có "saga coordinator", không có state machine trung tâm ra lệnh cho
  các bên.** Không service nào giữ "saga instance" theo dõi toàn giao dịch. Mỗi service chỉ: (1) phản ứng với một event
  đầu vào (`@EventPattern`), thực thi *transaction DB cục bộ của riêng nó*, rồi (2) phát *event của riêng nó* mô tả điều
  vừa xảy ra.
- Dòng điều khiển là chuỗi phản ứng độc lập: cart phát `cart.checkout`; order phản ứng và phát `order.created`
  (+ với VNPay, sau đó phản ứng `payment.completed` rồi phát `order.status.changed`); payment phản ứng IPN của VNPay và
  phát `payment.completed`; chat và user-profile là các *projector* cuối chuỗi, chỉ nhận và không phát gì.
- **Lời gọi đồng bộ duy nhất** (order → payment `POST /payments/vnpay`) chỉ là *request/response để xin một URL*, không
  phải điều phối saga — nó không đẩy bên nào khác tiến lên; saga vẫn tiến nhờ event `payment.completed`.

```mermaid
stateDiagram-v2
    [*] --> cart_checkout: customer checkout
    cart_checkout --> order_created: order-service tạo Order
    order_created --> payment_pending: VNPAY (PENDING)
    order_created --> cooking: COD (COOKING ngay)
    payment_pending --> cooking: payment.completed (IPN)
    cooking --> assigned: delivery.assigned → chat mở
    assigned --> delivering: handoff 2 phía (restaurant + shipper)
    delivering --> completed: order.closed → chat đóng
    cooking --> cancelled
    delivering --> cancelled
    completed --> [*]
    cancelled --> [*]
```

**Compensating transaction (đã có — timeout sweep):** saga choreography này nay có **một nhánh bồi hoàn theo thời gian**.
`ExpirePendingPaymentsWorker` (interval `ORDER_PAYMENT_SWEEP_INTERVAL_MS`, mặc định 60s) quét các đơn còn `PENDING` quá
`ORDER_PAYMENT_TIMEOUT_MS` (mặc định 600000ms = 10 phút) qua `findPendingPaymentsOlderThan(cutoff)`, gọi `order.cancel()`
trên aggregate, và lưu kèm outbox `[order.status.changed, order.closed]`. Nhờ vậy đơn VNPay không bao giờ kẹt
`PENDING` vĩnh viễn khi IPN/return không tới.
- An toàn với race: nếu một thanh toán hoàn tất *đúng lúc* sweep chạy, optimistic `version` (CAS) khiến một trong hai
  thua và bỏ qua — đơn không bị vừa COOKING vừa CANCELLED. `VNPAY_EXPIRE_MINUTES` (10) căn khớp timeout này.
- `order.closed` phát ra khi huỷ cũng kéo theo **đóng hội thoại** ở chat-service và **lật snapshot** ở user-profile —
  tức bồi hoàn *lan truyền* qua choreography, không cần orchestrator.
- *Vẫn chưa có* (trung thực): không có `PaymentFailedEvent`/`Refund*` hay hoàn kho — phạm vi demo dừng ở huỷ-do-quá-hạn.
  "Bù trừ" còn lại vẫn là **forward-recovery idempotent** (redeliver → áp lại).

### 6.3 Phân tích Outbox (đã hiện thực)

`order-service` và `restaurant-service` hiện thực **Transactional Outbox** đầy đủ (chi tiết cơ chế + sơ đồ ở mục 5.8):

- Bảng `OutboxMessage` + enum `OutboxStatus` trong `schema.prisma` của cả hai service (có migration).
- Event row được ghi **trong cùng `$transaction`** với thay đổi nghiệp vụ (`createForEvent` / `save(order, outbox[])` ở
  order; `MenuItemRepository.save(item, outbox?)` ở restaurant) — không còn cửa sổ dual-write.
- `OutboxRelay` poll + publish có confirm + đánh dấu `PUBLISHED`; backoff khi lỗi, `FAILED` sau `OUTBOX_MAX_ATTEMPTS`.
- `OrderOutboxFactory` / `RestaurantOutboxFactory` đúc `OutboxMessageInput` (`shared-messaging`) với `eventId` ổn định +
  `queue` lấy từ `QUEUE_NAMES`. **Đã kiểm chứng runtime** (`PENDING → PUBLISHED`; xem Phụ lục).
- `payment-service` (stateless) và `cart-service` (Redis) **không** dùng outbox — xem ghi chú cuối mục 5.8.

### 6.4 Idempotency / ProcessedEvent (đã hiện thực tốt)

Hai service stateful chứa **sổ cái idempotency** dạng bảng `ProcessedEvent { eventId @id, eventName, processedAt }`:

- `order-service` — exactly-once cho `cart.checkout` nhờ kết hợp `ProcessedEvent(eventId)` + `Order.cartId @unique` trong
  *một* `$transaction` (`prisma-order.repository.ts`).
- `user-profile-service` — `ProcessedEvent.create` là *câu lệnh đầu tiên* của `$transaction`; va chạm `P2002` ⇒ "đã xử lý"
  ⇒ no-op. Vì event mang *toàn bộ snapshot*, upsert theo `orderId` an toàn khi áp lại.

> Lưu ý sắc thái: `payment-service` mint `eventId` *mới* mỗi lần IPN, nên dedup phía consumer phải dựa trên **`orderId`**
> (qua guard `status===PENDING` của order-service), không phải `eventId`.

### 6.5 Tóm tắt từng service

**api-gateway** — *không* có domain/CQRS/messaging. Các pattern *có*: Reverse Proxy / API Gateway, Factory (`buildProxy`),
Chain of Responsibility (auth → proxy), JWKS caching + alg pinning, Trust boundary (strip-then-inject `x-user-*`).
Bản chất là edge có trạng thái duy nhất là cache JWKS in-memory.

**restaurant-service** — *mẫu mực DDD+CQRS+VSA*: 3 aggregate giàu hành vi (`Restaurant`/`Menu`/`MenuItem`, constructor
private + factory + invariant nội tại), Repository Port (abstract class kiêm DI token) ↔ Prisma Adapter, Data Mapper
(`toDomain`/`toPersistence`), đường ghi qua Command + domain + repo, đường đọc *bỏ qua* domain để query Prisma trực tiếp
(CQRS thật). Tiền là `priceMinor` (Int). **Có messaging (producer qua Outbox):** khi đổi giá/tình trạng món, handler ghi
`OutboxMessage(menu.item.updated)` trong cùng transaction với `MenuItem`; `OutboxRelay` publish (confirm). **Resource
ownership:** mọi thao tác ghi menu (`create-menu`, `create-menu-item`, `update-menu-price`, `update-menu-availability`)
qua `assertOwnsRestaurant` — chỉ admin hoặc nhà hàng *sở hữu* (`x-restaurant-id === :restaurantId`) mới được sửa.

**cart-service** — aggregate `Cart` (Redis JSON snapshot) ép *single-restaurant rule* + tổng tiền do server tính;
`CartItem` là value object. **ACL** `HttpRestaurantCatalogClient` lấy giá/tình trạng món *authoritative* từ restaurant-service
(dịch model lạ → `CatalogMenuItem`). Nay là **HYBRID**: vừa **producer** (`cart.checkout`, confirm; rồi *best-effort* xóa
cart — lỗi xóa bị nuốt để tránh retry gây trùng đơn) vừa **consumer** `menu.item.updated` — `Cart.applyMenuItemUpdate`
gỡ món hết hàng hoặc cập nhật giá trong các giỏ liên quan (tìm bằng Redis SCAN). Manual ACK + DLQ/retry như mọi consumer.

**order-service** — **trái tim của hệ thống** (chi tiết ở 5.5–5.6). Aggregate `Order` chứa state machine
(`ALLOWED_TRANSITIONS`) + tính lại tổng + đối chiếu `expectedTotalMinor`. Hybrid: 2 consumer (`cart.checkout`,
`payment.completed`) + phát 4 event **qua Outbox**. **Idempotency 2 lớp**, manual ACK + phân loại transient/poison +
DLQ/retry. **Aggregate nay là single source of truth:** các trường shipper + handoff 2 phía (`assignedShipperId/Name`,
`restaurantHandoffConfirmedAt`, `shipperPickupConfirmedAt`) + cột **`version`** thuộc `Order`; mọi mutation đi qua
phương thức aggregate (`assignShipper`, `confirmRestaurantHandoff`, `confirmShipperPickup`, `cancel`) và `save()` dùng
**optimistic concurrency** (`updateMany WHERE id, version` + tăng version; lệch ⇒ 409). Đã **bỏ hết** raw
`updateMany/$transaction` quanh domain; transition `COOKING→DELIVERING` (handoff 2 phía) chỉ còn một nơi.
**Resource ownership:** `assertCanManageOrder` (admin / nhà hàng sở hữu / shipper được phân công / khách đặt) + bảng đơn
`GET /orders/restaurant/:id` bắt buộc `x-restaurant-id` khớp. **Saga compensation:** worker sweep huỷ đơn quá hạn.

**payment-service** — *HTTP-only producer*, **stateless** (không DB). Logic VNPay thủ tục trong `VnpayService`:
ký HMAC-SHA512 trên query đã sort, so sánh chữ ký bằng `timingSafeEqual` (chống timing attack). 3 slice: tạo URL
(bảo vệ bằng `x-internal-api-key`), IPN (verify + phát `payment.completed`), return (chỉ 302 redirect, *không* phát event).
CQRS chỉ có nhánh Command (không có QueryBus/read-model). Không domain/port/Prisma/idempotency.

**chat-service** — hybrid, **pure consumer** (không phát event). Vòng đời hội thoại *hoàn toàn event-driven*:
`delivery.assigned` → upsert 2 hội thoại `(orderId, kind)`; `order.closed` → `updateMany` đóng. Idempotency **theo cấu trúc**
(`@@unique([orderId,kind])` + updateMany). *Không* có browser route tạo hội thoại. Handler phụ thuộc trực tiếp
`PrismaService` (không port). **Phân quyền theo tài nguyên:** `ChatActor {userId, roles, restaurantId}` + `isOwningRestaurant`
yêu cầu `x-restaurant-id === conversation.restaurantId` (không còn role-gated thô). List/read/send đều kind-scoped:
khách chỉ `SHIPPER_CUSTOMER` theo `customerId`, nhà hàng chỉ `SHIPPER_RESTAURANT` theo `restaurant_id`, tài xế được cả hai
hội thoại khi đúng `shipperId`; admin override để vận hành.
Manual ACK + DLQ/retry như mọi consumer.

**user-profile-service** — hybrid, **read-model projection xuyên service** (CQRS read-side). Consume `order.created` +
`order.status.changed`, dựng `UserOrderSnapshot` denormalized + `UserProfile`; stats tính on-read bằng `groupBy/aggregate`.
Idempotency bằng `ProcessedEvent` trong `$transaction`. Profile *lazy-provision* khi truy cập lần đầu. Không domain/port
(phụ thuộc trực tiếp Prisma). Định danh hoàn toàn từ header `x-user-*` (Keycloak `sub`), không tự verify JWT.

---

## 7. Vertical Slice Architecture (VSA)

### 7.1 Khái niệm & vì sao dùng

VSA tổ chức mã nguồn theo **lát cắt dọc = một tính năng/use case**, gom *toàn bộ* các tầng mà use case đó cần
(controller → command/query → handler → DTO) vào **một thư mục**. Trái với *Layered Architecture* (gom theo tầng kỹ thuật:
`controllers/`, `services/`, `repositories/`), VSA giảm "chạy ngang qua nhiều thư mục" khi thêm/sửa một tính năng — thay
đổi tập trung trong một slice, ít coupling chéo.

Trong dự án này, VSA được kết hợp với **CQRS** (mỗi slice là một Command hoặc Query) và **DDD** (slice gọi vào tầng domain
dùng chung của service).

### 7.2 VSA thể hiện trong backend

Mỗi service có thư mục `src/features/<aggregate>/<use-case>/`. Mỗi `<use-case>` là một slice tự chứa. Ví dụ điển hình
ở `order-service`:

```
features/orders/
├── process-checkout/              # SLICE (consumer cart.checkout)
│   ├── process-checkout.controller.ts   # @EventPattern + manual ACK/NACK
│   ├── process-checkout.command.ts      # Command (ProcessCheckoutCommand)
│   └── process-checkout.handler.ts      # @CommandHandler: domain + repo + ACL + publisher
├── update-status/                 # SLICE (HTTP PATCH)
│   ├── update-status.controller.ts
│   ├── update-status.dto.ts             # class-validator
│   ├── update-status.command.ts
│   └── update-status.handler.ts
├── get-order/                     # SLICE (Query — đọc Prisma trực tiếp)
│   ├── get-order.controller.ts
│   ├── get-order.query.ts
│   └── get-order.handler.ts        # @QueryHandler
├── order-board.view.ts            # read-model projection dùng CHUNG trong feature
├── order-profile-events.ts        # builder integration event dùng chung
└── orders.module.ts               # DI wiring toàn feature
```

Đặc điểm VSA quan sát được:
- **Một slice = một use case = một Command/Query.** Controller chỉ *dispatch* lên `CommandBus`/`QueryBus`; logic nằm trong handler.
- **Slice ghi (write)** đi qua domain aggregate + repository port (ví dụ `create-restaurant`, `process-checkout`).
- **Slice đọc (read)** thường *bỏ qua* domain/repo/mapper và query Prisma trực tiếp với `select` projection
  (ví dụ `get-orders`, `get-menus`) — đây là biểu hiện CQRS bên trong VSA.
- **Slice messaging** không có HTTP route; controller là `@EventPattern` consumer (ví dụ `open-delivery-chats`,
  `sync-order-snapshot`).
- **Helper dùng chung trong phạm vi feature** (read-model view, event builder) đặt ở gốc thư mục feature, *không* nâng lên
  global — giữ tính cục bộ của slice.

Sơ đồ một slice ghi điển hình (`process-checkout`):

```mermaid
flowchart LR
    subgraph SLICE["features/orders/process-checkout/ (1 vertical slice)"]
        CTRL["controller<br/>@EventPattern(cart.checkout)<br/>+ manual ACK/NACK"]
        CMD["ProcessCheckoutCommand"]
        HDL["@CommandHandler"]
    end
    DOMAIN["domain/order<br/>Order.createFromCheckout()"]
    REPO["OrderRepository (port)"]
    ACL["PaymentClient (port) → HttpPaymentClient"]
    PUB["OrderProfileEventPublisher"]

    CTRL --> CMD --> HDL
    HDL --> DOMAIN
    HDL --> REPO
    HDL --> ACL
    HDL --> PUB
```

### 7.3 VSA trên frontend (`apps/web`)

Frontend cũng theo **feature slice** (không tách `pages/`/`containers/` toàn cục):

```
apps/web/src/features/
├── auth/        # LoginScreen, AuthCallbackPage, useTokenAutoRefresh (slice-local hook)
├── customer/    # RestaurantList, Menu, Cart, Orders, OrderDetail
├── restaurant/  # Dashboard, MenuManager, IncomingOrders, shared.tsx (useOwnRestaurant — khoá theo restaurant_id của token)
├── shipper/     # AvailableDeliveries, ActiveDeliveries, shared.tsx
├── chat/        # ChatPage (dùng chung 3 vai trò, lọc hội thoại theo role/kind)
├── admin/  system/  settings/
```

Mỗi slice sở hữu màn hình + hook cục bộ + helper cục bộ, và export qua barrel (`index.tsx`). Đây là "VSA-flavored":
lát cắt dọc *thật* ở mức tính năng/màn hình, nhưng các mối quan tâm cắt ngang (truy cập dữ liệu, auth, observability) được
*tập trung* (một Zustand store + một service layer `ApiClient`/`RealClient`). Bản thân sidebar self-label nền tảng là
"DDD · CQRS · VSA · RabbitMQ".

### 7.4 Đánh giá VSA trong dự án

- **Điểm mạnh:** thêm một use case = thêm một thư mục slice + đăng ký trong module; ít chạm code hiện hữu; ánh xạ 1-1 với
  CQRS rất rõ ràng; dễ định vị (tìm theo nghiệp vụ thay vì theo tầng).
- **Điểm cần lưu ý:** một số logic dùng chung trong feature (read-model view, event builder) sống ở gốc feature — chấp nhận
  được nhưng cần kỷ luật để không phình thành "tầng service ẩn". Ở `order-service`, một vài slice ghi (`assign-delivery`,
  nhánh handoff của `update-status`) phá vỡ ranh giới domain để gọi raw Prisma — làm slice mất tính "thuần domain" và nên
  được hợp nhất về aggregate khi hardening.

---

## 8. Tổng kết: điểm mạnh & hạn chế đã biết

### 8.1 Điểm mạnh

- **Phân tách bounded context rõ ràng + database-per-service vật lý** (4 Postgres + 1 Redis tách biệt).
- **Decoupling qua hợp đồng dùng chung:** service không import lẫn nhau; chỉ phụ thuộc `shared-events`/`shared-types`
  ("the event is the only coupling").
- **DDD + CQRS + VSA được áp dụng nhất quán** ở các service stateful (đặc biệt restaurant/cart/order).
- **An toàn dữ liệu tiền tệ:** số nguyên minor-unit, tổng tiền do server tính + đối chiếu, giá lấy authoritative qua ACL.
- **Tính tin cậy messaging mạnh:** Transactional Outbox (order + restaurant), Publisher Confirms ở mọi producer, DLQ +
  retry-backoff (10s/30s/120s) cho mọi consumer, manual ACK (at-least-once), idempotency `ProcessedEvent`/cấu trúc/guard,
  queue durable + message persistent.
- **Saga choreography có bồi hoàn:** sweep tự huỷ đơn quá hạn + lan truyền `order.closed`; optimistic `version` chống race.
- **Phân quyền theo tài nguyên (không chỉ vai trò):** claim `restaurant_id` → `x-restaurant-id`; mỗi nhà hàng có tài
  khoản vận hành riêng, chỉ xem/sửa được đơn + menu của chính mình; tài xế chỉ thao tác đơn được phân công.
- **An ninh edge chắc:** single gateway, trust boundary strip-then-inject (gồm `x-restaurant-id`), JWKS + alg pinning,
  PKCE S256, HMAC timing-safe cho VNPay, `x-internal-api-key` cho lệnh tạo payment nội bộ.

### 8.2 Hạn chế đã biết (cơ hội hardening)

| Hạng mục | Hiện trạng | Khắc phục đề xuất |
| --- | --- | --- |
| **Transactional Outbox** | ✅ order + restaurant (`OutboxMessage` + `OutboxRelay`, confirm) | — |
| **Publisher Confirms** | ✅ mọi producer qua `RabbitGateway` (kênh confirm) | — |
| **DLQ / retry-backoff** | ✅ `<queue>.dlq` + `<queue>.retry.<ttl>ms` (10s/30s/120s) + giới hạn 5 lượt | — |
| **Saga compensation** | ✅ sweep tự huỷ đơn kẹt PENDING > 10 phút (phát status.changed + order.closed) | — |
| **Order aggregate split-brain** | ✅ shipper/handoff + cột `version` (optimistic) trong aggregate; bỏ raw `updateMany` | — |
| **Phân quyền tài nguyên** | ✅ **Hoàn chỉnh:** mỗi nhà hàng 1 tài khoản (claim `restaurant_id`); ownership bắt buộc trên bảng đơn + cập nhật đơn + ghi menu; chat lọc theo role/kind; tài xế theo phân công | Roster shipper bền vững (vẫn chưa có) |
| **`MenuItemUpdatedEvent`** | ✅ restaurant (producer, outbox) → cart (consumer hybrid) | — |
| **Hợp đồng tên hàng đợi** | ✅ `QUEUE_NAMES` + `ALL_QUEUE_NAMES` + `topologyFor()` trong `shared-messaging`; mọi service lấy default từ đó | FE `web/constants.ts` vẫn tự mirror tên queue (cosmetic) |
| **VNPay hoàn tất** | ✅ IPN (prod) **+** URL return verify-chữ-ký → publish idempotent (chạy được cả localhost); FE hiện "Đã thanh toán" | — |
| **Phiên đăng nhập / token** | ✅ realm đặt lifespan rộng (access 900s, SSO idle 3600s); bỏ logout-hop gây kẹt đăng nhập lại | — |
| **Realtime chat** | ❌ Đang polling (5s/3s), chưa WebSocket/SSE | Bổ sung WebSocket/SSE + unread counts |
| **Kiểm thử** | ❌ Chưa có test tự động; `lint` = `tsc --noEmit` | Bổ sung unit/integration test |
| **Dashboard hệ thống (FE)** | ⚠ Topology FE chưa vẽ `menu_item_updated_queue` + các queue DLQ/retry | Bổ sung hiển thị (cosmetic) |

---

> *Báo cáo này được tổng hợp từ phân tích trực tiếp mã nguồn của toàn bộ workspace (7 service + frontend + 3 package +
> hạ tầng). Các phát biểu về sự "có/không" của một pattern đều dựa trên kiểm chứng code thực tế, không suy diễn từ tài liệu.*

---

## Phụ lục — Kiểm chứng runtime (2026-06-26)

Dựng lại toàn bộ stack từ đầu (`docker compose down -v && docker compose up -d
--build`; 13 service `healthy` + Keycloak `up`) và chạy thử trực tiếp. **Đợt 2
dùng token Keycloak THẬT** (bật tạm `directAccessGrants` để lấy token headless,
đã hoàn nguyên sau khi test) — không chỉ token dev.

**Hạ tầng & messaging (đợt 1, vẫn xanh):**
- **Topology broker:** 5 hàng đợi chính + mỗi cái kèm `.dlq` và 3 hàng
  `.retry.{10000,30000,120000}ms` = **25 queue**. Bảng `OutboxMessage` ở
  `order_db` (9 rows) + `restaurant_db`; cột `Order.version` có. Relay + sweep
  khởi động, **0 dòng `ERROR/Exception`** trong log của cả 7 service.
- **Outbox + read-model (COD):** checkout COD → `Order` `COOKING`;
  `OutboxMessage(order.created)` `PENDING → PUBLISHED`; user-profile dựng snapshot.
- **`menu.item.updated` → giỏ:** đổi giá / đặt món hết hàng → giỏ tự cập nhật giá
  / gỡ món. Đã khôi phục seed.

**Sửa lỗi vận hành (đợt 2, token Keycloak thật):**
- **Claim & lifespan:** `pho1979 → restaurant_id=d1beac85…`, `pizzaforno →
  dd29e2ba…`, `buncha → 355ecaf8…` (đúng từng nhà hàng); `accessToken` lifespan =
  **900s** (đã áp dụng); `lan` (khách) không có `restaurant_id`.
- **Ownership bảng đơn:** `pho1979` xem bảng Pho 1979 → `200`; xem bảng Pizza Forno
  → `403`; `pizzaforno` xem bảng Pizza Forno → `200`.
- **Ownership ghi menu:** `pho1979` sửa giá món Pho 1979 → `204`; `pizzaforno` sửa
  giá món Pho 1979 → `403`.
- **Xác nhận/huỷ đơn (lỗi 403 đã sửa):** tạo đơn COD ở Pho 1979 (khách `lan`) →
  `pizzaforno` huỷ → `403`; `pho1979` (chủ đơn) huỷ → `200 CANCELLED`.
- **VNPay return reconcile:** tạo đơn VNPAY (`PENDING`) → gọi URL return có chữ ký
  hợp lệ → `302` `?paymentStatus=success` và đơn lật `PENDING → COOKING` (hoàn tất
  trên localhost dù không có IPN); chữ ký sai → `paymentStatus=invalid`, không lật.
- **Không có lỗi ngầm:** 5 DLQ đều rỗng sau các luồng; dữ liệu smoke-test đã dọn.
