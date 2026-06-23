# @food-delivery/web — Frontend apps (FoodFlow)

Một codebase Vite/React cho 4 frontend app riêng: system tracking, customer,
restaurant, và shipper.

- **Stack:** Vite + React 19 + TypeScript + Tailwind CSS v4 + Zustand + React Router.
- **Vị trí:** `apps/web` trong monorepo (pnpm workspace).

## Chạy nhanh

```bash
pnpm install
pnpm --filter @food-delivery/web dev:system      # http://localhost:3000
pnpm --filter @food-delivery/web dev:customer    # http://localhost:3001
pnpm --filter @food-delivery/web dev:restaurant  # http://localhost:3002
pnpm --filter @food-delivery/web dev:shipper     # http://localhost:3003
```

`pnpm --filter @food-delivery/web dev` là alias của `dev:system`.
`api-gateway` cho phép CORS từ cả 4 origin local `3000-3003`.

Build / kiểm tra kiểu:

```bash
pnpm --filter @food-delivery/web build   # tsc --noEmit && vite build
pnpm --filter @food-delivery/web lint    # tsc --noEmit
```

## Kết nối dữ liệu

Các frontend luôn gọi **api-gateway thật** (`:5000`) cho những endpoint backend đã
được build. Vì vậy khi chạy local cần bật backend trước:

```bash
docker compose up -d --build
```

Những phần backend chưa có endpoint riêng, như bảng đơn theo nhà hàng, shipper,
reviews, và một số realtime flow, vẫn dùng lớp dữ liệu mở rộng trong frontend và
có ghi chú trực tiếp trên màn hình.

### Đăng nhập — JWT

Hệ thống **chưa có auth-service**; gateway chỉ *verify* JWT HS256 ký bằng `JWT_SECRET`.
App **tự ký JWT trong trình duyệt** (Web Crypto) bằng secret bạn nhập ở
**Cài đặt** — secret này phải **trùng** `JWT_SECRET` trong `apps/api-gateway/.env`
hoặc giá trị compose mặc định `dev-only-secret-change-me-2026`. Frontend mặc định
dùng sẵn giá trị compose này.
`sub` của token = danh tính người dùng = `x-user-id` downstream.

## Bản đồ tính năng ↔ backend

| Màn hình | Endpoint backend | Ghi chú |
| -------- | -------------------- | ------- |
| Khách · Khám phá / Menu | `GET /api/v1/restaurants`, `GET …/menus` | public |
| Khách · Giỏ hàng | `GET/POST/DELETE /api/v1/cart…` | cần JWT |
| Khách · Đặt hàng | `POST /api/v1/cart/checkout` (202) | phát `cart.checkout` |
| Khách · Đơn của tôi | `GET /api/v1/orders`, `GET /:id`, `PATCH /:id/status` | owner-scoped |
| Nhà hàng · Thực đơn | `POST/PATCH /api/v1/restaurants/…` | cần JWT |
| Nhà hàng · Đơn đến | — (mở rộng) | frontend-only cho tới khi có endpoint theo nhà hàng |
| Tài xế · Giao hàng | — (mở rộng) | frontend-only cho tới khi có shipper service/endpoint |
| Đánh giá nhà hàng | — (mở rộng) | frontend-only |
| System Tracking · Admin Dashboard | — | quản lý demo users/restaurants/shippers |
| System Tracking · System Dashboard | — | app/API, infra, DB metrics + HTTP/event timeline |

## Kiến trúc thư mục

```
src/
  lib/         types (mirror contract), money, format, jwt, constants, nav
  data/        seed.ts (dữ liệu demo)
  services/    eventLog · realClient (gọi gateway) · apiClient
               frontend-only extension layer cho phần chưa có backend
  store/       useStore (Zustand: settings, auth, cart, activity log, toasts)
  components/  ui/ (UI kit) · layout/ (shell, sidebar, topbar) · system/ (viz)
  features/    admin · auth · settings · customer · restaurant · shipper · system
```

Điểm cốt lõi: mọi màn hình gọi dữ liệu qua **một `ApiClient`**. Mỗi thao tác ghi
một dòng vào **nhật ký hoạt động** → bảng **Hệ thống** vẽ sơ đồ service + timeline
event và nhấp nháy service khi nó phản hồi.
