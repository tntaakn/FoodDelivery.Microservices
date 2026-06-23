# Huong dan chay FoodDelivery.Microservices

Tai lieu nay la runbook local de chay demo tu backend den frontend. File nay da duoc dua vao `.gitignore`, nen co the dung nhu ghi chu rieng cho may local.

## 1. Yeu cau truoc khi chay

- Node.js >= 22.
- pnpm dung theo repo: `pnpm@10.33.2`.
- Docker Desktop dang chay.
- Chay lenh o thu muc goc repo: `d:\FoodDelivery.Microservices`.

Neu chua bat pnpm qua Corepack:

```powershell
corepack enable
pnpm install
```

## 2. Port cua he thong

| Thanh phan | Port |
| --- | --- |
| web FoodFlow | `http://localhost:3000` |
| api-gateway | `http://localhost:5000` |
| restaurant-service | `http://localhost:5001` |
| cart-service | `http://localhost:5002` |
| order-service | `http://localhost:5003` |
| restaurant-db Postgres | `localhost:5431` |
| order-db Postgres | `localhost:5532` |
| cart Redis | `localhost:6380` |
| RabbitMQ AMQP | `localhost:5673` |
| RabbitMQ Management UI | `http://localhost:15673` |

Tai khoan ha tang dev:

- Postgres: `food_delivery_user` / `SecurePassword123`
- RabbitMQ UI: `guest` / `guest`

## 3. Tao file moi truong

Copy cac file `.env.example` thanh `.env`:

```powershell
Copy-Item apps/api-gateway/.env.example apps/api-gateway/.env
Copy-Item apps/restaurant-service/.env.example apps/restaurant-service/.env
Copy-Item apps/cart-service/.env.example apps/cart-service/.env
Copy-Item apps/order-service/.env.example apps/order-service/.env
Copy-Item apps/web/.env.example apps/web/.env
```

Viec chay local hien tai la: Docker chi chay ha tang, cac Nest service chay tren host bang `pnpm dev`. Vi vay can doi hostname trong `.env` tu ten service Docker sang `localhost`.

`apps/api-gateway/.env`:

```env
PORT=5000
CORS_ORIGINS=http://localhost:3000
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=1d
RESTAURANT_SERVICE_URL=http://localhost:5001
CART_SERVICE_URL=http://localhost:5002
ORDER_SERVICE_URL=http://localhost:5003
PROXY_TIMEOUT_MS=30000
```

`apps/restaurant-service/.env`:

```env
PORT=5001
DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5431/restaurant_db?schema=public"
RABBITMQ_URL="amqp://guest:guest@localhost:5673"
```

`apps/cart-service/.env`:

```env
PORT=5002
REDIS_HOST=localhost
REDIS_PORT=6380
REDIS_COMMAND_TIMEOUT_MS=5000
CART_TTL_SECONDS=86400
RABBITMQ_URL="amqp://guest:guest@localhost:5673"
RABBITMQ_CART_CHECKOUT_QUEUE=cart_checkout_queue
RABBITMQ_PUBLISH_TIMEOUT_MS=5000
RESTAURANT_SERVICE_URL="http://localhost:5001"
RESTAURANT_HTTP_TIMEOUT_MS=5000
```

`apps/order-service/.env`:

```env
PORT=5003
DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5532/order_db?schema=public"
RABBITMQ_URL="amqp://guest:guest@localhost:5673"
RABBITMQ_CART_CHECKOUT_QUEUE=cart_checkout_queue
RABBITMQ_PREFETCH=1
```

`apps/web/.env`:

```env
VITE_GATEWAY_URL=http://localhost:5000
```

Luu y: `JWT_SECRET` trong `apps/api-gateway/.env` phai trung voi secret nhap trong man hinh Cai dat cua web khi dung che do Live.

## 4. Bat ha tang Docker

```powershell
pnpm docker:up
pnpm docker:ps
```

Dat khi `restaurant-db`, `order-db`, `cart-redis`, `message-broker` deu o trang thai running/healthy. Co the mo RabbitMQ UI tai `http://localhost:15673` bang `guest` / `guest`.

Dung hoac reset:

```powershell
pnpm docker:down
pnpm docker:reset
```

`pnpm docker:reset` se xoa volume, mat toan bo du lieu DB/Redis/RabbitMQ local.

## 5. Chay migration Prisma

Chay migration cho restaurant DB:

```powershell
$env:DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5431/restaurant_db?schema=public"
pnpm --filter @food-delivery/restaurant-service db:generate
pnpm --filter @food-delivery/restaurant-service db:migrate
Remove-Item Env:DATABASE_URL
```

Chay migration cho order DB:

```powershell
$env:DATABASE_URL="postgresql://food_delivery_user:SecurePassword123@localhost:5532/order_db?schema=public"
pnpm --filter @food-delivery/order-service db:generate
pnpm --filter @food-delivery/order-service db:migrate
Remove-Item Env:DATABASE_URL
```

Dat khi Prisma bao migration da apply thanh cong, khong co loi ket noi Postgres.

## 6. Chay backend services

Mo 4 terminal rieng, chay theo thu tu sau:

Terminal 1 - restaurant-service:

```powershell
pnpm --filter @food-delivery/restaurant-service dev
```

Terminal 2 - cart-service:

```powershell
pnpm --filter @food-delivery/cart-service dev
```

Terminal 3 - order-service:

```powershell
pnpm --filter @food-delivery/order-service dev
```

Terminal 4 - api-gateway:

```powershell
pnpm --filter @food-delivery/api-gateway dev
```

Kiem tra backend:

```powershell
Invoke-RestMethod http://localhost:5001/health
Invoke-RestMethod http://localhost:5002/health
Invoke-RestMethod http://localhost:5003/health
Invoke-RestMethod http://localhost:5000/health
```

Dat khi 4 endpoint health tra ve `status: ok`.

## 7. Seed du lieu toi thieu cho che do Live

Neu database moi tinh, Live mode se khong co nha hang nao. Co the seed nhanh mot nha hang, mot menu, mot mon qua `restaurant-service` truc tiep:

```powershell
$restaurant = Invoke-RestMethod -Method Post -Uri http://localhost:5001/api/v1/restaurants -ContentType "application/json" -Body (@{
  name = "Pho Demo Live"
  address = "12 Ly Quoc Su, Ha Noi"
  phone = "024 0000 0000"
} | ConvertTo-Json)

$menu = Invoke-RestMethod -Method Post -Uri "http://localhost:5001/api/v1/restaurants/$($restaurant.id)/menus" -ContentType "application/json" -Body (@{
  name = "Menu chinh"
} | ConvertTo-Json)

$item = Invoke-RestMethod -Method Post -Uri "http://localhost:5001/api/v1/restaurants/$($restaurant.id)/menus/$($menu.id)/items" -ContentType "application/json" -Body (@{
  name = "Pho bo tai"
  description = "Mon seed Live de demo gio hang va checkout"
  priceMinor = 55000
  isAvailable = $true
} | ConvertTo-Json)

$restaurant
$menu
$item
```

Dat khi:

```powershell
Invoke-RestMethod http://localhost:5000/api/v1/restaurants
```

tra ve nha hang vua tao. Cach seed tren chi phuc vu local dev, di truc tiep vao downstream service de nhanh hon viec tao JWT thu cong.

## 8. Chay frontend

Mo terminal moi:

```powershell
pnpm --filter @food-delivery/web dev
```

Mo `http://localhost:3000`.

Build/kiem tra frontend:

```powershell
pnpm --filter @food-delivery/web build
pnpm --filter @food-delivery/web lint
```

## 9. Tai khoan dang nhap demo

Backend hien chua co `auth-service`, chua co bang user va chua verify password. Man hinh login cua web dung persona co san; khi chay Live, web tu ky JWT HS256 bang `JWT_SECRET` ban nhap trong Cai dat.

Bang duoi la mau tai khoan de demo va thuyet minh. Cot mat khau la mat khau mau de dung khi sau nay them auth-service; hien tai UI khong hoi va khong validate mat khau.

| Vai tro | Ten hien thi | Email demo | User id / JWT `sub` | Mat khau mau |
| --- | --- | --- | --- | --- |
| Khach hang | Nguyen Thi Lan | `lan@demo.vn` | `seed-customer-lan` | `Demo@12345` |
| Nha hang | Quan Pho 1979 | `pho@demo.vn` | `seed-owner-pho` | `Demo@12345` |
| Tai xe | Tai xe Hung | `hung@demo.vn` | `seed-shipper-hung` | `Demo@12345` |
| Tat ca vai tro | Tai khoan Demo | `demo@demo.vn` | `demo-allroles` | `Demo@12345` |

Cach dung:

- Che do Demo: chon persona tren man hinh login, khong can backend.
- Che do Live: chon persona, vao Cai dat, chuyen Data source sang `Live`, de Gateway URL la `http://localhost:5000`, nhap JWT secret trung voi `apps/api-gateway/.env`.

## 10. The nao la dat

Che do Demo dat khi:

- Web mo duoc `http://localhost:3000`.
- Chon `Tai khoan Demo` hoac tung persona dang nhap duoc.
- Khach them mon vao gio, checkout tao don.
- Nha hang chuyen don tu `PENDING` sang `COOKING`.
- Tai xe chuyen don tu `COOKING` sang `DELIVERING`, roi `COMPLETED`.
- Man hinh He thong co activity log, topology nhap nhay theo HTTP/event mo phong.

Che do Live dat khi:

- Docker backing services healthy.
- 4 health endpoint backend deu tra ve `status: ok`.
- Gateway `GET http://localhost:5000/api/v1/restaurants` tra ve nha hang seed.
- Web o Live mode doc duoc danh sach nha hang qua gateway.
- Khach them mon vao gio va checkout thanh cong.
- order-service consume `cart.checkout` tu RabbitMQ va `GET /api/v1/orders` cua khach thay don moi `PENDING`.

Gioi han hien tai can nho khi demo Live:

- Chua co auth-service that, nen password chi la mau tai lieu.
- Backend chua co role-gating that cho `update-status`.
- Bang don theo nha hang, shipper board, review va realtime trong web van dung mock backend, ke ca khi dang o Live mode.
- Docker compose hien chi chay Postgres/Redis/RabbitMQ; cac Nest service va web chay tren host bang `pnpm`.

## 11. Lenh kiem tra tong hop

```powershell
pnpm --filter @food-delivery/api-gateway lint
pnpm --filter @food-delivery/restaurant-service lint
pnpm --filter @food-delivery/cart-service lint
pnpm --filter @food-delivery/order-service lint
pnpm --filter @food-delivery/web build
```

Neu can build tat ca workspace:

```powershell
pnpm build
```
