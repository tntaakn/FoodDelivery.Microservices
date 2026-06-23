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

## ⚙️ API Gateway (Giai đoạn 2) — lưu ý quan trọng

Gateway là app **NestJS**, port **5000**, là điểm tiếp xúc DUY NHẤT với trình duyệt
(CORS + verify JWT + định tuyến proxy xuống các service).

### 1. CORS kép (dual-CORS) — CHỈ bật CORS ở Gateway
`app.enableCors` chỉ đặt ở Gateway. **TẮT hoàn toàn CORS ở mọi microservice phía dưới.**
Nếu bật cả hai nơi, trình duyệt nhận 2 header `Access-Control-Allow-Origin` và báo lỗi
*"...header contains multiple values, but only one is allowed."* Origin cấu hình qua
`CORS_ORIGINS` (danh sách phân tách bằng dấu phẩy). Để rỗng ⇒ chặn mọi request (fail-closed,
có log cảnh báo).

### 2. KHÔNG parse body ở Gateway (`bodyParser: false`)
Đặt trong `main.ts`. Bắt buộc — nếu để Nest parse body, luồng (stream) POST/PUT bị nuốt và
proxy hỏng. Gateway forward nguyên `req.originalUrl` vì NestJS mount middleware kiểu
`app.use(prefix)` sẽ cắt mất `req.url` (từng là bug: downstream nhận `/` thay vì full path).

### 3. Trust boundary cho danh tính (`x-user-*`)
- Gateway luôn XÓA mọi header `x-user-id` / `x-user-email` / `x-user-roles` do client gửi,
  rồi chỉ chèn lại từ JWT đã verify. ⇒ Client KHÔNG thể giả mạo danh tính.
- Service dưới phải lấy `customerId` từ header `x-user-id` (Gateway đã tin cậy),
  **TUYỆT ĐỐI không** lấy từ body client.
- Claim được lọc CR/LF + ký tự điều khiển trước khi set header, và payload JWT được
  kiểm tra shape (bắt buộc `sub` là chuỗi không rỗng) ⇒ token dị dạng trả **401**, không
  làm crash tiến trình. Thuật toán verify ghim cứng **HS256** (chống alg/none confusion).

### 4. Public vs Protected
- **Public** (không token): `GET /api/v1/restaurants/**` (xem nhà hàng/menu).
- **Protected** (`Authorization: Bearer <JWT>`): toàn bộ `cart`, `orders`, và method ghi
  (POST/PUT/PATCH/DELETE) trên `restaurants`.
- Chưa có auth-service phát token → test cục bộ thì tự ký token HS256 bằng `JWT_SECRET`
  (bắt buộc có claim `sub`).

### 5. Timeout downstream
`PROXY_TIMEOUT_MS` (mặc định 30000) giới hạn thời gian chờ phản hồi từ service dưới;
upstream treo ⇒ Gateway trả **502** sạch (không giữ socket client mãi). Chỉ đặt
`proxyTimeout`, KHÔNG đặt thêm `timeout` (đặt cả hai gây reset socket thay vì 502).

### 6. Việc cần làm sau (follow-ups từ vòng review)
- **order-service**: thêm ràng buộc **UNIQUE trên `Order.cartId`** cho idempotency mức
  nghiệp vụ (`eventId` chỉ chống broker gửi trùng, KHÔNG chống publisher publish 2 lần).
  Đã thêm `cartId` vào `OrderCreatedEvent` để truy vết cart → order.
  **(✅ đã làm ở Giai đoạn 5 — xem mục Order Service bên dưới.)**
- **Hợp đồng `x-user-roles`**: hiện nối bằng dấu phẩy; chốt format + cách parse ở downstream
  trước khi có consumer đầu tiên.
- **Phiên bản hóa event**: chưa có `schemaVersion` / routing-key `.vN` — quyết định trước khi
  event chạy thật trên RabbitMQ.
- **`OrderCreatedEvent` đang "mỏng"** (chưa có `items` / `status`): quyết định thin vs
  event-carried-state khi viết consumer `create-order`.
- **Tiền tệ**: mọi field `*Minor` là **VND nguyên** (đơn tiền tệ duy nhất; VND không có
  đơn vị phụ). Cần đa tiền tệ sau này ⇒ thêm field `currency` (ISO-4217).
- **ESLint** chưa cấu hình (script `lint` của gateway hiện chỉ là `tsc --noEmit` = type-check).
- **Dockerfile** gateway đã build & boot OK (~58MB) nhưng việc ghép vào `docker-compose.yml`
  (+ `depends_on: service_healthy`) để dành cho giai đoạn dockerization.

## 🍽️ Restaurant Service (Giai đoạn 3) — lưu ý quan trọng

App **NestJS** port **5001**, bounded context Nhà hàng / Thực đơn / Món ăn, theo
**DDD + CQRS (`@nestjs/cqrs`) + Vertical Slice**. Phiên này **CHỈ HTTP + DB** (publish
RabbitMQ để dành sau).

### 1. Phân tầng DDD — tầng Domain phải "sạch"
- `src/domain/*` (entity + repository port) là **TypeScript thuần**: KHÔNG import Prisma,
  KHÔNG import NestJS. Lỡ import là vi phạm tầng.
- Entity là **rich domain**: đổi trạng thái qua hàm nghiệp vụ (vd `MenuItem.updatePrice`),
  KHÔNG gán thẳng property. Invariant nằm TRONG entity (giá âm hoặc không nguyên ⇒ ném lỗi).
- **Repository port = abstract class** ở tầng domain, dùng luôn làm DI token
  (`{ provide: MenuItemRepository, useClass: PrismaMenuItemRepository }`). Abstract class
  không kéo theo framework nên domain vẫn sạch.

### 2. CQRS — Ghi và Đọc đi hai đường khác nhau
- **Command (ghi):** Controller → Command → `CommandBus` → Handler → tạo/sửa **Entity** →
  `repository.save()` (qua Data Mapper xuống Prisma). Có nghiệp vụ + invariant.
- **Query (đọc):** **BỎ QUA** Domain + Repository. Handler tiêm thẳng `PrismaService`,
  `select` đúng cột cần, trả JSON cho client (Bước 3.5). Đừng map Entity → DTO ở đường đọc
  (thừa và chậm).

### 3. Data Mapper (Prisma ⇄ Domain)
- `*.mapper.ts`: `toDomain(row)` dựng lại Entity từ row Prisma; `toPersistence(entity)` bóc
  Entity thành object thô để `upsert`. Type Prisma (`Prisma.MenuItem`…) KHÔNG được rò lên
  tầng application/domain — chỉ sống ở `src/infrastructure/*`.
- `repository.save()` dùng **upsert theo id** ⇒ create-or-update, an toàn khi retry. `id`
  cấp ở controller bằng `randomUUID()` (không chờ DB sinh).

### 4. Định tuyến — MỌI route nằm dưới `/api/v1/restaurants`
Gateway chỉ proxy `api/v1/restaurants/**` và forward nguyên URL gốc. Route nào không nằm
dưới `/api/v1/restaurants` sẽ **không tới được service** qua gateway. Global prefix là
`api/v1` (trừ `/health`). **TẮT CORS** ở service này (gateway sở hữu CORS — xem dual-CORS).

### 5. Route lồng nhau PHẢI kiểm tra quan hệ cha–con
Bug phát hiện trong review: route `/restaurants/:rid/menus/:mid/items/:iid/...` khai báo
phân cấp, nhưng handler ban đầu chỉ dùng id lá ⇒ POST/PATCH với `rid`/`mid` **SAI** vẫn chạy.
Đã sửa: `create-menu-item` và `update-menu-price` xác minh menu thuộc đúng restaurant (và
item thuộc đúng menu) trong path; lệch ⇒ **404**, không ghi gì.

### 6. Tiền tệ
`priceMinor` là **Int (VND nguyên)**. Invariant ở entity (`updatePrice` chặn âm/không
nguyên); DTO `@IsInt() @Min(0)` là lớp chặn ở HTTP (phòng thủ nhiều lớp).

### 7. Map lỗi ở rìa (edge filters)
- Vi phạm invariant domain ⇒ ném `DomainError` (KHÔNG ném `HttpException` trong domain) →
  `DomainExceptionFilter` đổi thành **400**.
- Lỗi Prisma: `PrismaExceptionFilter` map **P2002→409** (unique), **P2003→409** (FK),
  **P2025→404**. `ValidationPipe` (whitelist + forbidNonWhitelisted + transform) chặn body
  sai ⇒ **400**.

### 8. Prisma — generate & migrate
- **`build` = `prisma generate && nest build`**, **`lint` = `prisma generate && tsc --noEmit`**:
  client Prisma phải generate TRƯỚC khi tsc, nếu không sẽ lỗi type.
- **Chạy migrate trên HOST** phải trỏ `localhost:5431` (vì `.env` đang ở chế độ Docker
  `restaurant-db:5432`). PowerShell:
  `$env:DATABASE_URL="postgresql://…@localhost:5431/restaurant_db?schema=public"; pnpm --filter @food-delivery/restaurant-service exec prisma migrate dev`
- **pnpm bỏ qua build-script của Prisma** (cảnh báo *"Ignored build scripts: @prisma/client,
  @prisma/engines, prisma"*). `prisma generate` vẫn chạy (tự tải engine). Muốn dứt điểm:
  `pnpm approve-builds` hoặc thêm `pnpm.onlyBuiltDependencies` vào `package.json` gốc.
- `PrismaService`: `onModuleInit` `$connect` có **retry 5×3s** (race condition DB),
  `onModuleDestroy` `$disconnect`; cần `app.enableShutdownHooks()` trong `main.ts`.

### 9. Test nhanh trên Windows PowerShell
- `Invoke-WebRequest` cần `-UseBasicParsing` (5.1 NonInteractive sẽ lỗi IE engine).
- **Đừng** truyền body `byte[]` cho `Invoke-RestMethod` (nó stringify thành "123 34…"); dùng
  chuỗi + `ContentType "application/json; charset=utf-8"` là UTF-8 chuẩn (đã verify round-trip).

### 10. tsconfig — đã chuyển sang `nodenext`
Cả `api-gateway` và `restaurant-service` đổi `module`/`moduleResolution` → **`nodenext`**
(+ `rootDir: ./src`, bỏ `baseUrl`) để dứt cảnh báo deprecation TS 6.0/7.0. Output vẫn là
**CommonJS** (không có `"type":"module"`) nên `node dist/main.js` không đổi. Giữ 2 config y hệt.

### 11. Còn để dành (follow-ups)
- **Publish `MenuItemUpdatedEvent` qua RabbitMQ** khi đổi giá (đã có contract trong
  `shared-events`, chưa wire `@nestjs/microservices` + amqplib).
- **ESLint** chưa cấu hình (giống gateway, `lint` mới chỉ là type-check).

## 🛒 Cart Service (Giai đoạn 4) — lưu ý quan trọng

App **NestJS** port **5002**, bounded context Giỏ hàng, theo **DDD + CQRS + Vertical Slice**.
Giỏ hàng nằm **trong Redis** (`ioredis`) — **không DB SQL**. Khi thêm món, service gọi
**HTTP east-west** sang restaurant-service để lấy giá/tên chuẩn (KHÔNG tin tiền từ client).
Checkout **phát `CartCheckoutEvent`** lên RabbitMQ (phía order-service GĐ5 hứng). Đây là phía "phát".

### 1. ⭐ Chống sập khi Redis rớt mạng (Bước 4.1) — yêu cầu cốt lõi
- `RedisService extends Redis` (giống `PrismaService extends PrismaClient`), gắn listener
  **`.on('error', …)`** ngay trong constructor. **Lý do sống còn:** EventEmitter phát sự kiện
  `'error'` mà **không có listener** thì Node **ném ra ngoài → sập tiến trình** (Docker thấy exit 1,
  crash-loop). Có listener ⇒ rớt mạng chỉ log rồi reconnect nền.
- Mỗi lệnh Redis ở `RedisCartRepository` bọc **try/catch** → lỗi đổi thành **503**
  ("Hệ thống cache đang gián đoạn"), KHÔNG để rò unhandled rejection. Thêm **`commandTimeout`** +
  **`retryStrategy`** (backoff có trần) để lệnh **fail-fast** thay vì treo khi mất kết nối.
- `/health` **KHÔNG đụng** Redis ⇒ liveness vẫn xanh khi cache gián đoạn.
- **Đã verify runtime:** trỏ vào Redis/RabbitMQ **chết** → app vẫn boot, `/health` 200, thao tác
  giỏ trả **503 sạch**, **tiến trình sống** (không crash). Đây là bằng chứng cho Bước 4.1.

### 2. Cấu trúc dữ liệu trong Redis (Bước 4.2)
- Key: **`food_delivery:cart:{userId}`** (`userId` = `x-user-id`). Value: `JSON.stringify(snapshot)`.
- Ghi bằng **`SETEX(key, 86400, value)`** (24h) ⇒ TTL **trượt** (re-apply mỗi lần ghi): giỏ đang dùng
  không hết hạn giữa chừng, giỏ bỏ quên **tự bay** ⇒ Redis không phình rác (memory leak).
- `load()` trả về **giỏ RỖNG** (không phải null) khi chưa có / đã hết TTL ⇒ handler khỏi check null.
  Value hỏng định dạng JSON ⇒ **tự lành** (coi như rỗng, ghi mới đè) thay vì 500 mãi tới khi hết TTL.

### 3. `Cart` aggregate giàu (Bước 4.3) — invariant nằm TRONG domain
- **Luật một-nhà-hàng:** mọi dòng trong giỏ phải cùng `restaurantId`; thêm món khác nhà hàng ⇒ ném
  `InvariantViolationError` → **400** ("Chỉ được đặt món cùng một nhà hàng…"). Dòng đầu khoá giỏ vào
  nhà hàng đó; xoá hết dòng ⇒ mở khoá (`restaurantId` về null).
- **Tổng tiền do server tính:** `totalMinor` luôn **suy ra từ các dòng** — TUYỆT ĐỐI không tin tổng
  client gửi. `CartItem` là VO giữ invariant số lượng/giá (số nguyên ≥ 1, **trần 100/món**, giá ≥ 0).
- Thêm món đã có ⇒ **gộp số lượng** + refresh giá/tên mới nhất (giá có thể đã đổi). Domain thuần TS:
  KHÔNG import NestJS/ioredis.

### 4. Lấy giá/tên CHUẨN qua gọi east-west (quyết định chốt với user)
- Add-item chỉ nhận `{restaurantId, menuItemId, quantity}` từ client — **không nhận tiền/tên**. Service
  gọi `GET {RESTAURANT_SERVICE_URL}/api/v1/restaurants/:id/menus` qua port **`RestaurantCatalogPort`**
  (adapter `fetch` + `AbortController` timeout), quét item để lấy `name`/`unitMinor`/`isAvailable` thật.
- Gọi **trực tiếp service-to-service** (KHÔNG qua gateway); endpoint đọc của restaurant là public nên
  không cần JWT. Item không có ⇒ **404**, hết hàng ⇒ **409**, restaurant-service treo/chết ⇒ **503**.
- ⇒ Muốn THÊM được vào giỏ thì restaurant-service phải đang chạy. (Đây là coupling đồng bộ đã chấp nhận.)

### 5. Danh tính chỉ từ header `x-user-id`
Decorator **`@CurrentUserId()`** đọc header `x-user-id` (gateway chèn từ JWT đã verify); thiếu/rỗng ⇒
**401**. `customerId` và key Redis **chỉ** lấy từ đây — KHÔNG bao giờ từ body (giống trust boundary GĐ2).

### 6. Checkout (Bước 4.4) — phát event, KHÔNG gọi order-service
Luồng `checkout-cart`: đọc giỏ → (giỏ rỗng ⇒ **400**) → sinh `cartId` **mới mỗi lần checkout**
(quyết định chốt; `eventId` chống broker gửi trùng) → dựng `CartCheckoutEvent` (totalMinor server-tính,
`items` là `LineItem[]`, `customerId` từ header, `occurredAt` ISO-8601) → **emit** lên RabbitMQ qua
`@nestjs/microservices` RMQ `ClientProxy` (queue **`cart_checkout_queue`**, `durable` + `persistent`) →
**xoá giỏ**. **KHÔNG gọi API order-service** — event là coupling duy nhất. Trả **202 Accepted**.
**Đã verify:** payload vào đúng queue, đúng shape hợp đồng, `customerId` từ header, giỏ bị xoá sau đó.

### 7. ⚠️ Gia cố độ tin cậy checkout (từ vòng review đối nghịch)
- **Publish có giới hạn thời gian** (`RABBITMQ_PUBLISH_TIMEOUT_MS`, dùng rxjs `timeout`): broker
  chết/treo ⇒ **fail-fast → 503** và **GIỮ giỏ** để retry, thay vì `await` treo vô hạn. (RMQ client của
  Nest dùng **non-confirm channel** nên `emit` resolve khi ghi vào buffer cục bộ — chưa chắc broker đã
  nhận; timeout là cách chặn treo, không phải xác nhận đã giao.)
- **Xoá giỏ sau publish là best-effort** (try/catch + log, vẫn trả 202): nếu publish OK nhưng Redis
  blip lúc `delete` thì **KHÔNG** được để 503 — vì user sẽ retry, mà `cartId` **mới mỗi lần** ⇒ phát
  event thứ 2 với `cartId` khác ⇒ order-service **không dedupe được → ĐƠN TRÙNG**. Giỏ sót tự bay theo TTL.

### 8. ⚠️ Giới hạn còn lại của idempotency (mang sang order-service)
- Giao tin là **buffer-acked, không broker-confirmed** ⇒ broker sập đúng khe sau khi ghi buffer nhưng
  trước khi persist có thể **mất 1 checkout**.
- **Hai checkout đồng thời** (double-click / 2 tab) sinh **2 `cartId`** ⇒ có thể tạo **2 đơn**.
- Bản vá triệt để (publisher confirms / **transactional outbox**; idempotency-key ổn định hoặc
  **GETDEL** consume nguyên tử) **để dành**. ⇒ **order-service BẮT BUỘC `UNIQUE(Order.cartId)`** làm
  chốt chặn (nhưng nó không bắt được 2 `cartId` khác nhau — xem GĐ5 mục Idempotency).

### 9. ⚠️ Gotcha build: `incremental: true` xung đột `deleteOutDir` của nest
`nest build` đặt `deleteOutDir: true` (xoá `dist` trước khi build), nhưng `.tsbuildinfo` (do
`incremental: true`) nằm ở **gốc project** (`apps/<svc>/tsconfig*.tsbuildinfo`), **sống sót** qua lần
xoá `dist`. Hệ quả: `tsc` tưởng các file **chưa đổi** từ lần build trước nên **không emit lại** chúng →
`dist` thiếu file → runtime sập `Cannot find module './app.module'` (hoặc thiếu `*.port.js`). **Đã sửa:
cart-service bỏ `incremental` khỏi `tsconfig.json`** (giữ `skipLibCheck: true`). Nếu service khác dính:
`rm apps/<svc>/*.tsbuildinfo` + `rm -rf apps/<svc>/dist` rồi build lại (order-service cũng đã bỏ
`incremental`; restaurant-service & gateway còn giữ — làm sạch tay khi gặp).

### 10. Parse biến môi trường số an toàn
Mọi env số (`CART_TTL_SECONDS`, `REDIS_COMMAND_TIMEOUT_MS`, `REDIS_PORT`, `RESTAURANT_HTTP_TIMEOUT_MS`,
`RABBITMQ_PUBLISH_TIMEOUT_MS`) qua helper **`parseIntEnv`** (NaN / ≤ 0 ⇒ về default). Tránh footgun: gõ
sai env ⇒ `Number()` ra **NaN** ⇒ `SETEX … NaN …` bị Redis từ chối ⇒ **mọi lần ghi 503**, hoặc timeout
bị coerce về 0 (vô hiệu hoá). Cùng họ với gotcha "shell `PORT` lấn át `.env`" của order-service.

### 11. Còn để dành (follow-ups)
- **Publisher confirms / transactional outbox** cho checkout (xem mục 8) — hardening để delivery thật
  sự at-least-once và emit/clear không lệch nhau.
- **Revalidate giỏ qua `MenuItemUpdatedEvent`**: cart-service có thể consume event đổi giá để cập nhật
  giá món đang nằm trong giỏ (hiện chỉ refresh giá lúc add-item).
- **ESLint** chưa cấu hình (giống các service khác, `lint` mới chỉ là `tsc --noEmit`).

## 🧾 Order Service (Giai đoạn 5) — lưu ý quan trọng

App **NestJS hybrid** port **5003**, bounded context Đơn hàng, theo **DDD + CQRS + Vertical
Slice**. Vừa là **HTTP server** (gateway proxy `api/v1/orders/**`) vừa là **consumer RabbitMQ**
của `CartCheckoutEvent`. Postgres (`order_db`) qua Prisma — **không Redis**. Đây là phía "hứng"
event mà cart-service phát ở GĐ4.

### 1. App hybrid + thứ tự khởi động (tránh race "consume trước khi DB sẵn sàng")
Trong `main.ts`: `app.connectMicroservice({ transport: RMQ, ... })`, rồi gọi **`app.listen(port)`
TRƯỚC**, **`app.startAllMicroservices()` SAU**. Lý do: `listen()` chạy `onModuleInit` (Prisma
`$connect`) nên khi consumer bắt đầu nuốt tin, kết nối DB đã sẵn sàng. Queue + option (`durable`)
phía consumer **PHẢI khớp** publisher của cart-service, nếu lệch broker từ chối redeclare (channel error).

### 2. Manual ACK (`noAck: false`) — KHÔNG dùng auto-ack
Cấu hình `noAck: false` trên RMQ transport ⇒ tự tay `channel.ack(msg)`. Tin nhắn chỉ rời queue
**sau khi** đơn đã lưu DB xong ⇒ sập tiến trình giữa chừng thì tin được gửi lại (an toàn nhờ
idempotency). Lấy channel/msg qua `RmqContext` (`ctx.getChannelRef()`, `ctx.getMessage()`).

**Chính sách ack/nack** (`process-checkout.controller.ts`):
- Thành công / trùng (idempotent skip) ⇒ **ack**.
- Lỗi hạ tầng **có thể phục hồi** ⇒ **nack + requeue** (`channel.nack(msg,false,true)`). Chỉ
  whitelist các mã Prisma **connection/timeout** (`P1001/P1002/P1008/P1017/P2024`) + `PrismaClient
  InitializationError`/`RustPanicError`.
- **Mọi thứ còn lại** (sai invariant, payload dị dạng, lỗi dữ liệu tất định) là **poison** ⇒
  **ack (drop)** + log. KHÔNG requeue, vì lỗi tất định sẽ loop vô hạn và (với `prefetchCount=1`)
  **chặn đầu hàng** toàn bộ checkout phía sau.
- ⚠ Bài học review: phân loại transient phải theo **mã lỗi**, KHÔNG theo class — đa số
  `PrismaClientKnownRequestError` là lỗi dữ liệu tất định (poison), chỉ vài mã connection mới đáng retry.

### 3. Idempotency (Chống lặp) — 2 lớp trong CHUNG 1 transaction
Trái tim GĐ5, ở `PrismaOrderRepository.createForEvent` (`prisma.$transaction`):
1. Ghi `ProcessedEvent(eventId)` (khóa chính) → broker gửi **đúp cùng eventId** đụng ở đây.
2. `Order.cartId` **UNIQUE** → publisher **publish lại cùng cart** (eventId mới) đụng ở đây.

Một trong hai đụng **`P2002`** → rollback toàn bộ → **không tạo đơn trùng**. Có fast-path
`hasProcessedEvent(eventId)` để bỏ qua dup đã biết trước khi mở transaction; hai ràng buộc UNIQUE
khiến check-then-insert **chống race** (không cần khóa — 2 redelivery đồng thời không thể cùng commit).
`ProcessedEvent` còn là **sổ truy vết** (traceability) các event đã nuốt. Đây là cả yêu cầu blueprint
(`eventId`) **lẫn** `UNIQUE(cartId)` mà `shared-events` bắt buộc.

### 4. Domain sạch + chống tiền tệ "độc"
- `Order` (aggregate) **tự tính lại `totalMinor` từ các dòng**, KHÔNG tin số trên event (đối chiếu,
  lệch ⇒ reject). Vì cột tiền là `Int` **32-bit** (max ~2.147 tỷ), domain chặn trần
  **`MAX_MONEY_MINOR = 2_000_000_000`** cho `unitMinor` lẫn `totalMinor` → tiền quá lớn/bị giả mạo
  bị loại ngay ở domain (poison/drop) thay vì **tràn cột** lúc INSERT rồi kẹt loop.
- `OrderItem` là **VO bất biến**: `create(...)` (validate dữ liệu vào, KHÔNG tin) **vs**
  `fromPersistence(...)` (rehydrate, **KHÔNG re-check**). Mapper khi load phải dùng `fromPersistence`
  (giống `MenuItem.fromPersistence` bên restaurant) — dùng `create` khi load sẽ buộc đơn cũ phải
  thỏa luật tạo HIỆN TẠI (siết trần sau này ⇒ không load nổi đơn cũ). Đây là 1 lỗi review đã sửa.
- **State machine** trong `Order.changeStatus`: `PENDING→COOKING→DELIVERING→COMPLETED`, `CANCELLED`
  từ trạng thái chưa-kết-thúc; `COMPLETED`/`CANCELLED` là cuối; cùng trạng thái = no-op. Sai bước ⇒
  ném `IllegalStateTransitionError` → **409**; invariant khác → **400** (`DomainExceptionFilter` map
  cả hai). Domain KHÔNG ném `HttpException`.

### 5. CQRS đọc + owner-scoping (chống IDOR)
- `get-orders` / `get-order` **bỏ qua** Domain + Repository: tiêm `PrismaService`, `select` cột cần.
- Lọc **cứng** theo `customerId` lấy từ header `x-user-id` (`@CurrentUserId()`, thiếu ⇒ **401**) —
  KHÔNG lấy từ body/query. Đơn không tồn tại HOẶC của người khác đều trả **404** (không lộ sự tồn tại
  đơn người khác). `update-status` cũng owner-scoped nhưng **chưa role-gate** (xem follow-ups).

### 6. ⚠️ Gotcha: enum TS không chạy được khi import runtime từ gói workspace dạng source
`shared-types`/`shared-events` resolve về `src/index.ts` (xem `exports`) ⇒ consumer runtime nạp
qua **type-stripping của Node**, loader này **từ chối `enum`** (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`
— enum cần sinh code, không chỉ xóa type). Chỉ lộ khi order-service là **consumer runtime đầu tiên**
của `OrderStatus`; các service khác chỉ import type-only/`const` (strip sạch). **Đã sửa: `OrderStatus`
giờ là `const` object + union type** (cùng `import { OrderStatus }` dùng được vừa value vừa type,
`@IsEnum(OrderStatus)` vẫn chạy). Quy tắc: giá trị runtime trong shared package phải strip-friendly
(`as const`, const thường) — KHÔNG `enum`, KHÔNG namespace — trừ khi các gói này bắt đầu build ra JS.

### 7. ⚠️ Gotcha: `@prisma/client` DÙNG CHUNG bị ghi đè giữa các service
restaurant-service và order-service cùng phụ thuộc `@prisma/client@^6.2.0` ⇒ pnpm trỏ về **cùng một**
package vật lý, và `prisma generate` ghi client sinh ra **vào đó**. Chạy `generate`/`build`/`lint` của
service kia sẽ **đè** client của order ⇒ lúc chạy nạp nhầm model, lỗi
`Cannot read properties of undefined (reading 'findUnique')` (vì `prisma.order` undefined — client
đang phản ánh schema restaurant). **Cách xử lý: generate lại đúng service ngay trước khi chạy nó**
(`pnpm --filter <svc> exec prisma generate` hoặc `build`), đừng chạy generate của service khác xen vào.
Trong Docker mỗi service có `node_modules` riêng nên đây là gotcha **chỉ ở dev trên host**. (Sửa tận
gốc sau: cho mỗi service một `output` dir riêng trong block `generator`.)

### 8. ⚠️ Gotcha: biến môi trường `PORT` của shell lấn át `.env`
`@nestjs/config`/dotenv **KHÔNG override** biến đã có trong `process.env`. Nếu shell host đang có
`PORT=5001`, nó thắng `.env` (`PORT=5003`) và app âm thầm bind sai cổng. Khi chạy host nên set `PORT`
tường minh: `$env:PORT="5003"; pnpm --filter @food-delivery/order-service start` (hoặc xóa biến ambient).

### 9. Prisma — generate & migrate trên HOST
- `build` = `prisma generate && nest build`; `lint` = `prisma generate && tsc --noEmit` (giống restaurant).
- Migrate trên HOST trỏ **`localhost:5532`** (`.env` đang ở chế độ Docker `order-db:5432`):
  `$env:DATABASE_URL="postgresql://…@localhost:5532/order_db?schema=public"; pnpm --filter @food-delivery/order-service exec prisma migrate dev`
- `tsconfig.json` **bỏ `incremental`** (giống cart-service) để tránh xung đột với `deleteOutDir` của nest.
- `PrismaService`: `onModuleInit` `$connect` retry 5×3s; cần `app.enableShutdownHooks()`.

### 10. Còn để dành (follow-ups)
- **Publish `OrderCreatedEvent`** sau khi tạo đơn — đã defer (chưa có consumer; giống restaurant defer
  `MenuItemUpdatedEvent`). Khi làm: emit trong/sau transaction (cân nhắc transactional outbox).
- **Dead-letter queue + backoff** cho poison message (giờ chỉ log rồi drop) và cho trường hợp **DB sập
  kéo dài** (giờ requeue loop tới khi DB hồi). Đây là hướng hardening production.
- **Role-based authz** cho `update-status` (nhà hàng/admin đẩy trạng thái; khách chỉ được hủy) — hiện
  bất kỳ chủ đơn nào cũng tự đẩy được state machine của đơn mình.
- **ESLint** chưa cấu hình (giống các service khác).

## 🖥️ Web demo — FoodFlow (Giai đoạn 6) — lưu ý quan trọng

SPA **Vite + React 19 + TypeScript + Tailwind v4** ở `apps/web` (`@food-delivery/web`), port **3000**.
Mục tiêu: demo **toàn bộ tính năng + luồng tương tác** với 3 vai trò (khách/nhà hàng/tài xế) và **bảng
trực quan hóa hệ thống**. Chốt với user: **hybrid**, **Vite+React+TS+Tailwind**, đủ 4 nhóm tính năng.

### 1. Cổng 3000 = khớp CORS gateway (đừng đổi tùy tiện)
Dev server đặt `server.port = 3000` trong `vite.config.ts` vì `CORS_ORIGINS` mặc định của gateway là
`http://localhost:3000`. Đổi cổng ⇒ Live mode bị CORS chặn (hoặc phải thêm origin vào `.env` gateway).

### 2. Hai chế độ dữ liệu (toggle ở topbar / Cài đặt)
- **Demo (mặc định)**: `MockBackend` trong trình duyệt mô phỏng 4 service + RabbitMQ/Redis/PG, ghi lại
  từng hop để vẽ event bus. Không cần Docker. Demo được **luồng cross-role đầy đủ** + tính năng chưa có.
- **Live**: `RealClient` gọi `api-gateway:5000` cho endpoint ĐÃ build. Cần Docker + 4 service.
- Chọn theo method ở facade `services/apiClient.ts`: built endpoint theo `mode`; **tính năng mở rộng
  (shipper, bảng đơn theo nhà hàng, đánh giá, toggle availability) LUÔN mô phỏng** (backend chưa có
  endpoint liệt kê đơn theo nhà hàng/toàn cục, chưa có vai trò shipper). UI hiện banner nhắc khi ở Live.

### 3. JWT ký trong trình duyệt (vì chưa có auth-service)
`lib/jwt.ts` ký **HS256** bằng Web Crypto (`crypto.subtle`). Secret nhập ở **Cài đặt** (mặc định =
placeholder của `.env.example` gateway) và **phải TRÙNG `JWT_SECRET`** trong `apps/api-gateway/.env`,
nếu không gateway trả 401. `sub` claim = danh tính = `x-user-id` downstream.
- ⚠️ **Gotcha TS 5.7**: `TextEncoder().encode()` trả `Uint8Array<ArrayBufferLike>`, KHÔNG khớp `BufferSource`
  (cần `ArrayBufferView<ArrayBuffer>`, vì `ArrayBufferLike` gồm cả `SharedArrayBuffer`). Fix: copy bytes vào
  `Uint8Array<ArrayBuffer>` mới rồi mới đưa cho `importKey`/`sign` (xem `utf8()` trong `jwt.ts`).

### 4. Một facade `ApiClient` + runtime đọc state tươi
Store (`store/useStore.ts`, Zustand + persist) tạo **1** `ApiClient` với `ApiRuntime` getter gọi `get()`
nên luôn đọc `mode`/`auth`/settings mới nhất; sink `log/pulse/setServiceStatus` ghi vào store. Mọi màn hình
gọi qua client này — **KHÔNG `fetch` trực tiếp**. Mỗi thao tác (thật/mô phỏng) đẩy 1 `ActivityEntry` →
`features/system` + `components/system` vẽ sơ đồ service nhấp nháy + timeline + inspector + activity dock.

### 5. Persona đăng nhập gắn id seed (demo phong phú ngay)
`features/auth/LoginScreen.tsx`: "Nguyễn Thị Lan" = `sub: seed-customer-lan` (có sẵn đơn để theo dõi),
"Quán Phở 1979" = `seed-owner-pho`, "Tài xế Hùng" = `seed-shipper-hung` (có đơn DELIVERING), "Tài khoản
Demo" = đủ 3 vai trò. Đơn seed ở `data/seed.ts` (id ổn định để cross-ref khớp).

### 6. Realtime = polling 5s (tạm)
Khách (OrderDetail), nhà hàng (IncomingOrders), tài xế (boards) poll mỗi 5s **chỉ khi chưa terminal**;
poll nền **không** bật toast lỗi (chỉ foreground/spinner mới toast) + có `aliveRef` chống setState sau
unmount. Khi backend publish `OrderCreatedEvent`/có WebSocket/SSE thì thay polling bằng push thật.

### 7. Build & gotcha
- `pnpm --filter @food-delivery/web dev|build|lint`. Build = `tsc --noEmit && vite build`.
- **Tailwind v4** dùng plugin `@tailwindcss/vite` + `@import 'tailwindcss'` trong `index.css` (không cần
  `tailwind.config.js`); token tùy biến (vd `brand-*`) khai báo trong block `@theme`. Class tone phải là
  **chuỗi tĩnh** (xem `components/ui/tones.ts`) để scanner sinh ra — KHÔNG nội suy `bg-${x}`.
- pnpm cảnh báo *"Ignored build scripts: esbuild"* là **bình thường** — vite vẫn build OK (binary nằm ở
  optional dep theo nền tảng). Muốn dứt điểm: `pnpm approve-builds` hoặc thêm vào `pnpm.onlyBuiltDependencies`.
- `verbatimModuleSyntax` TẮT, `moduleResolution: bundler`, alias `@/* → src/*` (cả `tsconfig` lẫn `vite.config`).

### 8. Còn để dành (follow-ups)
- Smoke-test trên trình duyệt (build+typecheck đã xanh, chưa chạy headless trong phiên).
- Dockerize `apps/web` (nginx tĩnh) + thêm vào `docker-compose` khi tới giai đoạn dockerization.
- Realtime thật (WebSocket/SSE) thay polling; nối khi backend phát `OrderCreatedEvent`.
- ESLint/Prettier cho `apps/web` (giống các service, hiện `lint` mới là `tsc --noEmit`).
