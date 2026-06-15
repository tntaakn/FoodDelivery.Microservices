import { Bike, Info, MapPin, Store } from 'lucide-react';
import type { AdminOrderView, OrderItemView } from '@/lib/types';

/**
 * Shared helpers + cosmetic widgets for the shipper (driver) boards. The shipper
 * role has NO backend — everything here is purely simulated/decorative.
 */

/** Live-mode banner shown on both shipper screens (extended, simulated feature). */
export function LiveModeNote() {
  return (
    <div className="mb-5 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-800">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
      <span>
        Vai trò tài xế là tính năng mở rộng (chưa có ở backend) — luôn chạy dữ liệu mô phỏng.
      </span>
    </div>
  );
}

/** Compact items summary, e.g. "Phở bò × 2 · Trà đá × 1". */
export function itemsSummary(items: OrderItemView[]): string {
  if (items.length === 0) return 'Không có món';
  return items.map((it) => `${it.name} × ${it.quantity}`).join(' · ');
}

/**
 * Deterministic, cosmetic "distance" derived from the order id so the same order
 * always shows the same figure. Range ~0.5–6.0 km. Clearly decorative only.
 */
export function fakeDistanceKm(orderId: string): number {
  let hash = 0;
  for (let i = 0; i < orderId.length; i++) {
    hash = (hash * 31 + orderId.charCodeAt(i)) >>> 0;
  }
  const km = 0.5 + (hash % 5500) / 1000; // 0.5 .. 6.0
  return Math.round(km * 10) / 10;
}

export function formatDistanceKm(orderId: string): string {
  return `~${fakeDistanceKm(orderId).toFixed(1).replace('.', ',')} km`;
}

/**
 * A cosmetic delivery "map": a horizontal route line from the restaurant to the
 * customer with a bike marker positioned ~70% along. No real map library.
 */
export function MockRoute({ order }: { order: AdminOrderView }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-4">
      <div className="relative mx-auto max-w-md">
        {/* base line */}
        <div className="absolute left-3 right-3 top-3 h-0.5 rounded-full bg-slate-200" />
        {/* progressed portion up to the bike (~70%) */}
        <div className="absolute left-3 top-3 h-0.5 rounded-full bg-sky-400" style={{ width: 'calc(70% - 0.75rem)' }} />

        {/* endpoints */}
        <div className="relative flex items-start justify-between">
          <div className="flex flex-col items-center text-center">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
              <Store className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="flex flex-col items-center text-center">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
              <MapPin className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>

        {/* bike marker, ~70% along */}
        <div
          className="absolute -top-1.5 -translate-x-1/2 text-sky-600"
          style={{ left: '70%' }}
          aria-hidden
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-sky-200 bg-white shadow-sm">
            <Bike className="h-4 w-4" />
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-start justify-between gap-3 text-xs">
        <div className="min-w-0 text-left">
          <p className="font-medium text-slate-700">Nhà hàng</p>
          <p className="truncate text-slate-500">{order.restaurantName}</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="font-medium text-slate-700">Khách</p>
          <p className="truncate text-slate-500">{order.deliveryAddress}</p>
        </div>
      </div>
    </div>
  );
}
