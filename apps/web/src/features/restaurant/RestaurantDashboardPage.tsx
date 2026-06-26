import {
  ChefHat,
  CheckCircle2,
  Clock,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LoadingBlock,
  PageHeader,
  Stat,
  StatusBadge,
} from '@/components/ui';
import { STATUS_META } from '@/lib/constants';
import { formatRelative } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { OrderStatus, type AdminOrderView } from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { useOwnRestaurant } from './shared';

export function RestaurantDashboardPage() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);

  const { restaurantId, restaurant, loading: loadingList } = useOwnRestaurant();

  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!restaurantId) {
      setOrders([]);
      return;
    }
    setLoadingOrders(true);
    try {
      setOrders(await client.listOrdersByRestaurant(restaurantId));
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoadingOrders(false);
    }
  }, [client, restaurantId, toast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    const by = (s: OrderStatus) => orders.filter((o) => o.status === s).length;
    const revenue = orders
      .filter((o) => o.status === OrderStatus.COMPLETED)
      .reduce((acc, o) => acc + o.totalMinor, 0);
    return {
      pending: by(OrderStatus.PENDING),
      cooking: by(OrderStatus.COOKING),
      delivering: by(OrderStatus.DELIVERING),
      completed: by(OrderStatus.COMPLETED),
      revenue,
    };
  }, [orders]);

  const recent = useMemo(
    () =>
      [...orders]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5),
    [orders],
  );

  return (
    <div>
      <PageHeader
        icon={<ChefHat className="h-5 w-5" />}
        title="Tổng quan nhà hàng"
        subtitle={
          restaurant ? `Đơn hàng và doanh thu của ${restaurant.name}.` : 'Theo dõi đơn hàng và doanh thu.'
        }
      />

      {loadingList ? (
        <LoadingBlock label="Đang tải nhà hàng…" />
      ) : !restaurantId ? (
        <EmptyState
          icon={<Store className="h-10 w-10" />}
          title="Tài khoản chưa gắn nhà hàng"
          description="Tài khoản nhà hàng này chưa được gán nhà hàng nào (thiếu claim restaurant_id). Liên hệ quản trị viên để được cấp quyền."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat
              label={STATUS_META.PENDING.label}
              value={counts.pending}
              tone={STATUS_META.PENDING.tone}
              icon={<Clock className="h-4 w-4" />}
            />
            <Stat
              label={STATUS_META.COOKING.label}
              value={counts.cooking}
              tone={STATUS_META.COOKING.tone}
              icon={<ChefHat className="h-4 w-4" />}
            />
            <Stat
              label={STATUS_META.DELIVERING.label}
              value={counts.delivering}
              tone={STATUS_META.DELIVERING.tone}
              icon={<Truck className="h-4 w-4" />}
            />
            <Stat
              label={STATUS_META.COMPLETED.label}
              value={counts.completed}
              tone={STATUS_META.COMPLETED.tone}
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <Stat
              label="Doanh thu"
              value={formatVnd(counts.revenue)}
              tone="brand"
              icon={<Wallet className="h-4 w-4" />}
              hint="Tổng đơn hoàn tất"
            />
          </div>

          <Card className="mt-6">
            <CardHeader
              title="Đơn gần đây"
              subtitle="5 đơn mới nhất của nhà hàng."
              action={
                <Link to="/restaurant/orders">
                  <Button variant="ghost" size="sm">
                    Xem tất cả đơn
                  </Button>
                </Link>
              }
            />
            <CardBody className="p-0">
              {loadingOrders ? (
                <LoadingBlock label="Đang tải đơn…" />
              ) : recent.length === 0 ? (
                <EmptyState
                  className="m-5"
                  icon={<Clock className="h-10 w-10" />}
                  title="Chưa có đơn nào"
                  description="Các đơn mới sẽ xuất hiện ở đây."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {recent.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {o.customerName}
                        </p>
                        <p className="text-xs text-slate-400">{formatRelative(o.createdAt)}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={o.status} />
                        <span className="text-sm font-semibold text-slate-900">
                          {formatVnd(o.totalMinor)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
