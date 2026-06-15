import { MapPin, Phone, Search, Store, UtensilsCrossed } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, CardBody, EmptyState, Input, LoadingBlock, PageHeader } from '@/components/ui';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { RestaurantListItem } from '@/lib/types';

export function RestaurantListPage() {
  const client = useStore((s) => s.client);
  const mode = useStore((s) => s.mode);
  const toast = useStore((s) => s.toast);

  const [restaurants, setRestaurants] = useState<RestaurantListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRestaurants(await client.listRestaurants());
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, toast]);

  useEffect(() => {
    void load();
  }, [load, mode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (onlyActive && !r.isActive) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [restaurants, query, onlyActive]);

  return (
    <div>
      <PageHeader
        icon={<UtensilsCrossed className="h-5 w-5" />}
        title="Khám phá nhà hàng"
        subtitle="Chọn một nhà hàng để xem thực đơn và đặt món."
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc địa chỉ…"
            className="pl-9"
          />
        </div>
        <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={onlyActive}
            onChange={(e) => setOnlyActive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-500 focus:ring-brand-400"
          />
          Chỉ nhà hàng đang mở
        </label>
      </div>

      {loading ? (
        <LoadingBlock label="Đang tải nhà hàng…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Store className="h-10 w-10" />}
          title="Không tìm thấy nhà hàng"
          description="Thử đổi từ khóa tìm kiếm hoặc bỏ bộ lọc đang mở."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r) => (
            <Link
              key={r.id}
              to={`/customer/restaurants/${r.id}`}
              className="group block focus:outline-none"
            >
              <Card className="h-full transition-all group-hover:-translate-y-0.5 group-hover:border-brand-300 group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-brand-400">
                <CardBody>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-base font-semibold text-slate-900">{r.name}</h3>
                    {r.isActive ? (
                      <Badge tone="emerald" dot>
                        Đang mở
                      </Badge>
                    ) : (
                      <Badge tone="slate" dot>
                        Tạm đóng
                      </Badge>
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5 text-sm text-slate-500">
                    <p className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate">{r.address ?? 'Chưa có địa chỉ'}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>{r.phone ?? 'Chưa có số điện thoại'}</span>
                    </p>
                  </div>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
