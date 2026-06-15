import { Inbox, MapPin } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingBlock,
  PageHeader,
  StatusBadge,
  Tabs,
  type TabItem,
} from '@/components/ui';
import {
  allowedTransitions,
  STATUS_META,
  TRANSITION_LABEL,
} from '@/lib/constants';
import { formatRelative } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { OrderStatus, type AdminOrderView } from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { LiveSimNote, RestaurantSelect, useRestaurants } from './shared';

const POLL_MS = 5000;

const TAB_ORDER: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.COOKING,
  OrderStatus.DELIVERING,
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
];

function itemsSummary(order: AdminOrderView): string {
  return order.items.map((i) => `${i.name} × ${i.quantity}`).join(', ');
}

export function IncomingOrdersPage() {
  const client = useStore((s) => s.client);
  const mode = useStore((s) => s.mode);
  const toast = useStore((s) => s.toast);

  const { restaurants, loading: loadingList, selectedRestaurantId, setSelectedRestaurant } =
    useRestaurants();

  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<OrderStatus>(OrderStatus.PENDING);
  // Track the exact (order, transition) in flight so only the clicked button spins.
  const [acting, setActing] = useState<{ id: string; next: OrderStatus } | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Silent reload used by polling (no spinner flicker).
  const refresh = useCallback(
    async (showSpinner: boolean) => {
      if (!selectedRestaurantId) {
        setOrders([]);
        return;
      }
      if (showSpinner) setLoading(true);
      try {
        const data = await client.listOrdersByRestaurant(selectedRestaurantId);
        if (aliveRef.current) setOrders(data);
      } catch (e) {
        if (showSpinner) {
          if (isApiError(e)) toast('error', e.message);
          else toast('error', 'Có lỗi xảy ra');
        }
      } finally {
        if (showSpinner && aliveRef.current) setLoading(false);
      }
    },
    [client, selectedRestaurantId, toast],
  );

  // Keep a stable ref so the polling interval always calls the latest closure.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    void refresh(true);
  }, [refresh, mode]);

  useEffect(() => {
    if (!selectedRestaurantId) return;
    const id = window.setInterval(() => {
      void refreshRef.current(false);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [selectedRestaurantId, mode]);

  const grouped = useMemo(() => {
    const g: Record<OrderStatus, AdminOrderView[]> = {
      PENDING: [],
      COOKING: [],
      DELIVERING: [],
      COMPLETED: [],
      CANCELLED: [],
    };
    for (const o of orders) g[o.status].push(o);
    for (const s of TAB_ORDER) {
      g[s].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return g;
  }, [orders]);

  const tabs: TabItem[] = TAB_ORDER.map((s) => ({
    key: s,
    label: STATUS_META[s].label,
    badge: grouped[s].length,
  }));

  const act = async (order: AdminOrderView, next: OrderStatus) => {
    setActing({ id: order.id, next });
    try {
      await client.adminUpdateOrderStatus(order.id, next);
      await refresh(false);
      toast('success', `Đơn đã chuyển sang "${STATUS_META[next].label}".`);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      if (aliveRef.current) setActing(null);
    }
  };

  const visible = grouped[activeTab];

  return (
    <div>
      <PageHeader
        icon={<Inbox className="h-5 w-5" />}
        title="Đơn đến"
        subtitle="Xử lý đơn theo trạng thái. Tự động làm mới mỗi 5 giây."
        actions={
          <RestaurantSelect
            restaurants={restaurants}
            value={selectedRestaurantId}
            onChange={setSelectedRestaurant}
          />
        }
      />

      <LiveSimNote />

      {loadingList ? (
        <LoadingBlock label="Đang tải nhà hàng…" />
      ) : restaurants.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-10 w-10" />}
          title="Chưa có nhà hàng nào"
          description="Tạo nhà hàng ở trang Tổng quan để bắt đầu nhận đơn."
        />
      ) : (
        <>
          <Tabs
            items={tabs}
            active={activeTab}
            onChange={(k) => setActiveTab(k as OrderStatus)}
            className="mb-5"
          />

          {loading ? (
            <LoadingBlock label="Đang tải đơn…" />
          ) : visible.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-10 w-10" />}
              title="Không có đơn"
              description={`Không có đơn ở trạng thái "${STATUS_META[activeTab].label}".`}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visible.map((order) => {
                const transitions = allowedTransitions('restaurant', order.status);
                return (
                  <Card key={order.id}>
                    <CardBody>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {order.customerName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {formatRelative(order.createdAt)}
                          </p>
                        </div>
                        <StatusBadge status={order.status} />
                      </div>

                      <p className="mt-3 text-sm text-slate-700">{itemsSummary(order)}</p>

                      <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{order.deliveryAddress}</span>
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <span className="text-base font-semibold text-slate-900">
                          {formatVnd(order.totalMinor)}
                        </span>
                        {transitions.length > 0 && (
                          <div className="flex items-center gap-2">
                            {transitions.map((next) => (
                              <Button
                                key={next}
                                size="sm"
                                variant={next === OrderStatus.CANCELLED ? 'danger' : 'primary'}
                                loading={acting?.id === order.id && acting?.next === next}
                                disabled={acting?.id === order.id && acting?.next !== next}
                                onClick={() => act(order, next)}
                              >
                                {TRANSITION_LABEL[next] ?? STATUS_META[next].label}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
