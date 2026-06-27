import { Bike, CheckCircle2, MessageCircle, Package, Store, User, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
import { ChatConversationKind, OrderStatus } from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { AdminOrderView } from '@/lib/types';
import { itemsSummary, MockRoute } from './shared';

const POLL_MS = 5000;

export function ActiveDeliveriesPage() {
  const client = useStore((s) => s.client);
  const auth = useStore((s) => s.auth);
  const toast = useStore((s) => s.toast);
  const navigate = useNavigate();

  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<{
    id: string;
    action: 'pickup' | 'complete' | 'cancel';
  } | null>(null);
  const [chatting, setChatting] = useState<{ orderId: string; kind: ChatConversationKind } | null>(null);
  const aliveRef = useRef(true);

  const load = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        const data = await client.listDeliveries('mine');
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
  }, [load]);

  const mine = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.status === 'COOKING' || o.status === 'DELIVERING') &&
          o.assignedShipperId === auth?.sub,
      ),
    [orders, auth],
  );

  async function confirmPickup(orderId: string) {
    setActing({ id: orderId, action: 'pickup' });
    try {
      const result = await client.adminUpdateOrderStatus(orderId, OrderStatus.DELIVERING);
      toast(
        'success',
        result.status === OrderStatus.DELIVERING
          ? 'Đã chuyển sang đang giao.'
          : 'Đã xác nhận nhận hàng. Chờ nhà hàng xác nhận bàn giao.',
      );
      await load(false);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
      await load(false);
    } finally {
      if (aliveRef.current) setActing(null);
    }
  }

  async function complete(orderId: string) {
    setActing({ id: orderId, action: 'complete' });
    try {
      await client.adminUpdateOrderStatus(orderId, OrderStatus.COMPLETED);
      toast('success', 'Đã giao xong — cảm ơn bạn!');
      await load(false);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
      await load(false);
    } finally {
      if (aliveRef.current) setActing(null);
    }
  }

  async function cancelUnreachable(orderId: string) {
    setActing({ id: orderId, action: 'cancel' });
    try {
      await client.adminUpdateOrderStatus(orderId, OrderStatus.CANCELLED);
      toast('success', 'Đã hủy đơn vì không liên hệ được người nhận.');
      await load(false);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
      await load(false);
    } finally {
      if (aliveRef.current) setActing(null);
    }
  }

  async function openChat(order: AdminOrderView, kind: ChatConversationKind) {
    setChatting({ orderId: order.id, kind });
    try {
      const conversations = await client.listConversations({ orderId: order.id });
      const conversation = conversations.find((item) => item.kind === kind);
      if (!conversation) {
        toast('info', 'Hội thoại đang được mở tự động, vui lòng thử lại sau vài giây.');
        return;
      }
      navigate(`/shipper/messages?conversationId=${conversation.id}`);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      if (aliveRef.current) setChatting(null);
    }
  }

  return (
    <div>
      <PageHeader
        icon={<Bike className="h-5 w-5" />}
        title="Đơn của tôi"
        subtitle="Các đơn bạn đã nhận, từ lúc đến lấy hàng tới khi giao xong."
      />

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

                {o.status === OrderStatus.COOKING && (
                  <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    {o.shipperPickupConfirmedAt
                      ? 'Bạn đã xác nhận nhận hàng. Đang chờ nhà hàng xác nhận bàn giao.'
                      : o.restaurantHandoffConfirmedAt
                        ? 'Nhà hàng đã xác nhận giao món. Bấm “Đã nhận hàng” khi bạn đã cầm món.'
                        : 'Hãy đến nhà hàng lấy hàng. Đơn sẽ sang đang giao sau khi hai bên cùng xác nhận.'}
                  </p>
                )}

                <div className="mt-4">
                  <MockRoute order={o} />
                </div>

                <p className="mt-3 flex items-start gap-2 text-sm text-slate-500">
                  <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 truncate">{o.customerName}</span>
                </p>

                <p className="mt-2 line-clamp-2 text-xs text-slate-500">{itemsSummary(o.items)}</p>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={chatting?.orderId === o.id && chatting?.kind === ChatConversationKind.SHIPPER_CUSTOMER}
                    onClick={() => void openChat(o, ChatConversationKind.SHIPPER_CUSTOMER)}
                  >
                    <MessageCircle className="h-4 w-4" />
                    Khách
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={chatting?.orderId === o.id && chatting?.kind === ChatConversationKind.SHIPPER_RESTAURANT}
                    onClick={() => void openChat(o, ChatConversationKind.SHIPPER_RESTAURANT)}
                  >
                    <Store className="h-4 w-4" />
                    Nhà hàng
                  </Button>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-lg font-semibold text-slate-900">{formatVnd(o.totalMinor)}</span>
                  {o.status === OrderStatus.COOKING ? (
                    <Button
                      onClick={() => void confirmPickup(o.id)}
                      loading={acting?.id === o.id && acting.action === 'pickup'}
                      disabled={
                        acting !== null ||
                        o.shipperPickupConfirmedAt !== null
                      }
                    >
                      <Package className="h-4 w-4" />
                      {o.shipperPickupConfirmedAt ? 'Chờ nhà hàng' : 'Đã nhận hàng'}
                    </Button>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        variant="outline"
                        onClick={() => void cancelUnreachable(o.id)}
                        loading={acting?.id === o.id && acting.action === 'cancel'}
                        disabled={acting !== null}
                      >
                        <XCircle className="h-4 w-4" />
                        Không liên hệ được
                      </Button>
                      <Button
                        onClick={() => void complete(o.id)}
                        loading={acting?.id === o.id && acting.action === 'complete'}
                        disabled={acting !== null}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Đã giao xong
                      </Button>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
