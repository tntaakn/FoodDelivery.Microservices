import { MapPin, Package, Receipt, Store } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingBlock,
  PageHeader,
  StatusBadge,
  Tabs,
} from '@/components/ui';
import type { TabItem } from '@/components/ui';
import { formatRelative, shortId } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { OrderStatus } from '@/lib/types';
import type { OrderStatus as OrderStatusT, OrderSummaryView } from '@/lib/types';

type Filter = 'ALL' | OrderStatusT;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: OrderStatus.PENDING, label: 'Chờ thanh toán' },
  { key: OrderStatus.CONFIRMING, label: 'Chờ xác nhận' },
  { key: OrderStatus.COOKING, label: 'Đang chuẩn bị' },
  { key: OrderStatus.DELIVERING, label: 'Đang giao' },
  { key: OrderStatus.COMPLETED, label: 'Hoàn tất' },
  { key: OrderStatus.CANCELLED, label: 'Đã hủy' },
];

export function OrdersPage() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);

  const [orders, setOrders] = useState<OrderSummaryView[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setOrders(await client.listOrders());
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      ALL: orders.length,
      PENDING: 0,
      CONFIRMING: 0,
      COOKING: 0,
      DELIVERING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const o of orders) c[o.status] += 1;
    return c;
  }, [orders]);

  const tabs: TabItem[] = FILTERS.map((f) => ({
    key: f.key,
    label: f.label,
    badge: counts[f.key],
  }));

  const filtered = useMemo(
    () => (filter === 'ALL' ? orders : orders.filter((o) => o.status === filter)),
    [orders, filter],
  );

  return (
    <div>
      <PageHeader
        icon={<Receipt className="h-5 w-5" />}
        title="Đơn của tôi"
        subtitle="Theo dõi trạng thái các đơn hàng của bạn."
      />

      <Tabs items={tabs} active={filter} onChange={(k) => setFilter(k as Filter)} className="mb-5" />

      {loading ? (
        <LoadingBlock label="Đang tải đơn hàng…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="Chưa có đơn hàng"
          description={
            filter === 'ALL'
              ? 'Bạn chưa đặt đơn nào. Hãy khám phá các nhà hàng!'
              : 'Không có đơn nào ở trạng thái này.'
          }
          action={
            filter === 'ALL' ? (
              <Link to="/customer">
                <Button>
                  <Store className="h-4 w-4" />
                  Khám phá nhà hàng
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((o) => (
            <Link key={o.id} to={`/customer/orders/${o.id}`} className="group block focus:outline-none">
              <Card className="h-full transition-all group-hover:-translate-y-0.5 group-hover:border-brand-300 group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-brand-400">
                <CardBody>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={o.status} />
                    <span className="font-mono text-xs text-slate-400">#{shortId(o.id)}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-lg font-bold text-slate-900">{formatVnd(o.totalMinor)}</span>
                    <span className="text-sm text-slate-500">{o.itemCount} món</span>
                  </div>
                  <p className="mt-2 flex items-center gap-2 text-sm text-slate-500">
                    <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="truncate">{o.deliveryAddress}</span>
                  </p>
                  <p className="mt-2 text-xs text-slate-400">{formatRelative(o.createdAt)}</p>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
