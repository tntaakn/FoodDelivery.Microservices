import { Bike, CheckCircle2, Package, User } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import { formatRelative } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { OrderStatus } from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { AdminOrderView } from '@/lib/types';
import { itemsSummary, LiveModeNote, MockRoute } from './shared';

const POLL_MS = 5000;

export function ActiveDeliveriesPage() {
  const client = useStore((s) => s.client);
  const auth = useStore((s) => s.auth);
  const mode = useStore((s) => s.mode);
  const toast = useStore((s) => s.toast);

  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState<string | null>(null);
  const aliveRef = useRef(true);

  const load = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        const data = await client.listDeliveries();
        if (aliveRef.current) setOrders(data);
      } catch (e) {
        // Silent background polls must not spam toasts every 5s.
        if (showSpinner) {
          if (isApiError(e)) toast('error', e.message);
          else toast('error', 'Có lỗi xảy ra');
        }
      } finally {
        if (showSpinner && aliveRef.current) setLoading(false);
      }
    },
    [client, toast],
  );

  useEffect(() => {
    aliveRef.current = true;
    void load(true);
    const id = window.setInterval(() => void load(false), POLL_MS);
    return () => {
      aliveRef.current = false;
      window.clearInterval(id);
    };
  }, [load, mode]);

  const mine = useMemo(
    () => orders.filter((o) => o.status === 'DELIVERING' && o.assignedShipperId === auth?.sub),
    [orders, auth],
  );

  async function complete(orderId: string) {
    setCompleting(orderId);
    try {
      await client.adminUpdateOrderStatus(orderId, OrderStatus.COMPLETED);
      toast('success', 'Đã giao xong — cảm ơn bạn!');
      await load(false);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
      await load(false);
    } finally {
      if (aliveRef.current) setCompleting(null);
    }
  }

  return (
    <div>
      <PageHeader
        icon={<Bike className="h-5 w-5" />}
        title="Đang giao"
        subtitle="Các đơn bạn đang trên đường giao tới khách."
      />

      {mode === 'live' && <LiveModeNote />}

      {loading ? (
        <LoadingBlock label="Đang tải đơn đang giao…" />
      ) : mine.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="Bạn chưa nhận đơn nào"
          description="Sang tab Đơn khả dụng để nhận đơn giao."
          action={
            <Link to="/shipper">
              <Button variant="outline">
                <Package className="h-4 w-4" />
                Xem đơn khả dụng
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {mine.map((o) => (
            <Card key={o.id} className="flex h-full flex-col">
              <CardBody className="flex flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-slate-900">{o.restaurantName}</h3>
                    <p className="text-xs text-slate-400">{formatRelative(o.createdAt)}</p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>

                <div className="mt-4">
                  <MockRoute order={o} />
                </div>

                <p className="mt-3 flex items-start gap-2 text-sm text-slate-500">
                  <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 truncate">{o.customerName}</span>
                </p>

                <p className="mt-2 line-clamp-2 text-xs text-slate-500">{itemsSummary(o.items)}</p>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-lg font-semibold text-slate-900">{formatVnd(o.totalMinor)}</span>
                  <Button
                    onClick={() => void complete(o.id)}
                    loading={completing === o.id}
                    disabled={completing !== null && completing !== o.id}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Đã giao xong
                  </Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
