import { Bike, MapPin, Navigation, Package, Store, User } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, CardBody, EmptyState, LoadingBlock, PageHeader, Stat } from '@/components/ui';
import { formatRelative } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { AdminOrderView } from '@/lib/types';
import { formatDistanceKm, itemsSummary } from './shared';

const POLL_MS = 5000;

export function AvailableDeliveriesPage() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const navigate = useNavigate();

  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [myActiveCount, setMyActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState<string | null>(null);
  const aliveRef = useRef(true);

  const load = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        // Two bounded, server-filtered queries: available orders to claim, plus a
        // count of the orders already assigned to me (for the header stat).
        const [available, mine] = await Promise.all([
          client.listDeliveries('available'),
          client.listDeliveries('mine'),
        ]);
        if (aliveRef.current) {
          setOrders(available);
          setMyActiveCount(mine.length);
        }
      } catch (e) {
        // Only surface errors on the foreground (spinner) load; silent polls
        // must not spam toasts every 5s.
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
  }, [load]);

  // The server already scopes this to unassigned COOKING orders; keep a defensive
  // client filter so a stale row never slips onto the available board.
  const available = useMemo(
    () => orders.filter((o) => o.status === 'COOKING' && o.assignedShipperId == null),
    [orders],
  );

  async function accept(orderId: string) {
    setAccepting(orderId);
    try {
      await client.assignDelivery(orderId);
      toast('success', 'Đã nhận đơn — hãy đến nhà hàng lấy hàng.');
      await load(false);
      navigate('/shipper/active');
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
      await load(false);
    } finally {
      if (aliveRef.current) setAccepting(null);
    }
  }

  return (
    <div>
      <PageHeader
        icon={<Package className="h-5 w-5" />}
        title="Đơn khả dụng"
        subtitle="Các đơn đang chuẩn bị và chưa có tài xế nhận."
      />

      <div className="mb-6 grid grid-cols-2 gap-4 sm:max-w-md">
        <Stat
          label="Đơn khả dụng"
          value={available.length}
          icon={<Package className="h-4 w-4" />}
          tone="sky"
        />
        <Stat
          label="Tôi đang giao"
          value={myActiveCount}
          icon={<Bike className="h-4 w-4" />}
          tone="emerald"
        />
      </div>

      {loading ? (
        <LoadingBlock label="Đang tải đơn khả dụng…" />
      ) : available.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="Chưa có đơn nào sẵn sàng"
          description="Khi có đơn đang chuẩn bị và chưa có tài xế, đơn sẽ xuất hiện ở đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {available.map((o) => (
            <Card key={o.id} className="flex h-full flex-col">
              <CardBody className="flex flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Store className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-slate-900">{o.restaurantName}</h3>
                      <p className="text-xs text-slate-400">{formatRelative(o.createdAt)}</p>
                    </div>
                  </div>
                  <Badge tone="sky" dot>
                    <Navigation className="h-3 w-3" />
                    {formatDistanceKm(o.id)}
                  </Badge>
                </div>

                <div className="mt-3 space-y-1.5 text-sm text-slate-500">
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0">{o.deliveryAddress}</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0 truncate">{o.customerName}</span>
                  </p>
                </div>

                <p className="mt-3 line-clamp-2 text-xs text-slate-500">{itemsSummary(o.items)}</p>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-lg font-semibold text-slate-900">{formatVnd(o.totalMinor)}</span>
                  <Button
                    onClick={() => void accept(o.id)}
                    loading={accepting === o.id}
                    disabled={accepting !== null && accepting !== o.id}
                  >
                    <Bike className="h-4 w-4" />
                    Nhận đơn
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
