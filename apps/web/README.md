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

## Hai chế độ dữ liệu (Hybrid) — đổi ở góc trên phải hoặc trong Cài đặt

| Chế độ | Nguồn dữ liệu | Cần gì |
| ------ | ------------- | ------ |
| **Demo (mặc định)** | Mock backend + **event bus mô phỏng** ngay trong trình duyệt (đúng API contract). | Không cần gì — chạy độc lập. |
| **Live** | Gọi **api-gateway thật** (`:5000`) cho tính năng đã build (nhà hàng, giỏ, đơn). | Docker + 4 service chạy + tự ký JWT. |

- **Demo** trình diễn được **toàn bộ luồng cross-role** (khách đặt → nhà hàng xác nhận →
  tài xế giao → khách thấy hoàn tất) và cả tính năng **chưa có ở backend** (shipper,
  realtime, đăng nhập). Đây là chế độ tốt nhất để demo luồng.
- **Live** chứng minh các endpoint **đã build** hoạt động thật. Vì backend **chưa có**
  endpoint liệt kê đơn theo nhà hàng/toàn cục và **chưa có** vai trò shipper, các bảng
  của **nhà hàng/tài xế luôn dùng dữ liệu mô phỏng** (có banner nhắc trong app).

### Đăng nhập (Live) — JWT

Hệ thống **chưa có auth-service**; gateway chỉ *verify* JWT HS256 ký bằng `JWT_SECRET`.
Ở chế độ Live, app **tự ký JWT trong trình duyệt** (Web Crypto) bằng secret bạn nhập ở
**Cài đặt** — secret này phải **trùng** `JWT_SECRET` trong `apps/api-gateway/.env`.
`sub` của token = danh tính người dùng = `x-user-id` downstream.

## Bản đồ tính năng ↔ backend

| Màn hình | Endpoint thật (Live) | Ghi chú |
| -------- | -------------------- | ------- |
| Khách · Khám phá / Menu | `GET /api/v1/restaurants`, `GET …/menus` | public |
| Khách · Giỏ hàng | `GET/POST/DELETE /api/v1/cart…` | cần JWT |
| Khách · Đặt hàng | `POST /api/v1/cart/checkout` (202) | phát `cart.checkout` |
| Khách · Đơn của tôi | `GET /api/v1/orders`, `GET /:id`, `PATCH /:id/status` | owner-scoped |
| Nhà hàng · Thực đơn | `POST/PATCH /api/v1/restaurants/…` | cần JWT |
| Nhà hàng · Đơn đến | — (mở rộng) | **mô phỏng** (backend chưa có liệt kê theo nhà hàng) |
| Tài xế · Giao hàng | — (mở rộng) | **mô phỏng** (chưa có vai trò shipper) |
| Đánh giá nhà hàng | — (mở rộng) | **mô phỏng** |
| System Tracking · Admin Dashboard | — | quản lý demo users/restaurants/shippers |
| System Tracking · System Dashboard | — | app/API, infra, DB metrics + HTTP/event timeline |

## Kiến trúc thư mục

```
src/
  lib/         types (mirror contract), money, format, jwt, constants, nav
  data/        seed.ts (dữ liệu demo)
  services/    eventLog · mockBackend (mô phỏng 4 service + RabbitMQ/Redis/PG)
               realClient (gọi gateway) · apiClient (facade chọn live/mock)
  store/       useStore (Zustand: settings, auth, cart, activity log, toasts)
  components/  ui/ (UI kit) · layout/ (shell, sidebar, topbar) · system/ (viz)
  features/    admin · auth · settings · customer · restaurant · shipper · system
```

Điểm cốt lõi: mọi màn hình gọi dữ liệu qua **một `ApiClient`** (facade). Mỗi thao tác
(thật hoặc mô phỏng) ghi một dòng vào **nhật ký hoạt động** → bảng **Hệ thống** vẽ sơ đồ
service + timeline event và nhấp nháy service khi nó phản hồi.
