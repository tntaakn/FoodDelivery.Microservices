import { ArrowLeft, Banknote, CreditCard, MapPin, MessageCircle, Package, Star, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LoadingBlock,
  Modal,
  PageHeader,
  StatusStepper,
} from '@/components/ui';
import { allowedTransitions, STATUS_META } from '@/lib/constants';
import { formatDateTime, shortId } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { ChatConversationKind, OrderStatus, PaymentMethod } from '@/lib/types';
import type { OrderDetailView } from '@/lib/types';

const POLL_MS = 5000;

function isTerminal(status: OrderStatus): boolean {
  return status === OrderStatus.COMPLETED || status === OrderStatus.CANCELLED;
}

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const [searchParams, setSearchParams] = useSearchParams();

  const [order, setOrder] = useState<OrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [openingChat, setOpeningChat] = useState(false);

  const aliveRef = useRef(true);

  // Initial load (with spinner + 404 detection).
  const load = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setNotFound(false);
    try {
      const o = await client.getOrder(orderId);
      if (aliveRef.current) setOrder(o);
    } catch (e) {
      if (isApiError(e) && e.status === 404) {
        if (aliveRef.current) setNotFound(true);
      } else if (isApiError(e)) {
        toast('error', e.message);
      } else {
        toast('error', 'Có lỗi xảy ra');
      }
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [client, orderId, toast]);

  useEffect(() => {
    aliveRef.current = true;
    void load();
    return () => {
      aliveRef.current = false;
    };
  }, [load]);

  // VNPay return: the payment-service redirects back here with `paymentStatus`.
  // The return already reconciled the order server-side (idempotent), so we just
  // surface the result, clean the URL (so a refresh doesn't re-toast), and reload.
  useEffect(() => {
    const paymentStatus = searchParams.get('paymentStatus');
    if (!paymentStatus) return;
    if (paymentStatus === 'success') {
      toast('success', 'Thanh toán VNPay thành công. Đơn của bạn đang được xử lý.');
    } else if (paymentStatus === 'failed') {
      toast('error', 'Thanh toán VNPay chưa hoàn tất hoặc đã bị huỷ.');
    } else if (paymentStatus === 'invalid') {
      toast('error', 'Chữ ký giao dịch VNPay không hợp lệ.');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('paymentStatus');
    next.delete('paymentProvider');
    setSearchParams(next, { replace: true });
    void load();
  }, [searchParams, setSearchParams, toast, load]);

  // Realtime polling while the order is not terminal (silent refresh, no spinner).
  // Keyed only on terminality so a poll's state update doesn't reset the interval.
  const terminal = order ? isTerminal(order.status) : true;
  useEffect(() => {
    if (!orderId || terminal) return;
    const id = window.setInterval(async () => {
      try {
        const fresh = await client.getOrder(orderId);
        if (aliveRef.current) setOrder(fresh);
      } catch {
        /* ignore transient poll failures */
      }
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [client, orderId, terminal]);

  const cancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      await client.updateOrderStatus(order.id, OrderStatus.CANCELLED);
      setConfirmOpen(false);
      toast('success', 'Đã hủy đơn hàng.');
      await load();
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setCancelling(false);
    }
  };

  const openShipperChat = async () => {
    if (!order?.assignedShipperId) return;
    setOpeningChat(true);
    try {
      const conversations = await client.listConversations({ orderId: order.id });
      const conversation = conversations.find(
        (item) => item.kind === ChatConversationKind.SHIPPER_CUSTOMER,
      );
      if (!conversation) {
        toast('info', 'Hội thoại đang được mở tự động, vui lòng thử lại sau vài giây.');
        return;
      }
      navigate(`/customer/messages?conversationId=${conversation.id}`);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      if (aliveRef.current) setOpeningChat(false);
    }
  };

  const backLink = (
    <Link
      to="/customer/orders"
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-700"
    >
      <ArrowLeft className="h-4 w-4" />
      Đơn của tôi
    </Link>
  );

  if (loading) {
    return (
      <div>
        {backLink}
        <LoadingBlock label="Đang tải đơn hàng…" />
      </div>
    );
  }

  if (notFound || !order) {
    return (
      <div>
        {backLink}
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="Không tìm thấy đơn"
          description="Đơn hàng này không tồn tại hoặc bạn không có quyền xem."
          action={
            <Link to="/customer/orders">
              <Button variant="outline" size="sm">
                Về danh sách đơn
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const canCancel = allowedTransitions('customer', order.status).includes(OrderStatus.CANCELLED);
  const canPayWithVnpay =
    order.paymentMethod === PaymentMethod.VNPAY &&
    order.status === OrderStatus.PENDING &&
    order.paymentUrl;
  const canChatWithShipper = order.assignedShipperId != null;

  return (
    <div>
      {backLink}

      <PageHeader
        icon={<Package className="h-5 w-5" />}
        title={`Đơn #${shortId(order.id)}`}
        subtitle={STATUS_META[order.status].description}
        actions={
          canCancel || canPayWithVnpay || canChatWithShipper ? (
            <>
              {canChatWithShipper && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={openingChat}
                  onClick={() => void openShipperChat()}
                >
                  <MessageCircle className="h-4 w-4" />
                  Nhắn tài xế
                </Button>
              )}
              {canPayWithVnpay && (
                <Button
                  size="sm"
                  onClick={() => {
                    window.location.assign(order.paymentUrl ?? '');
                  }}
                >
                  <CreditCard className="h-4 w-4" />
                  Thanh toán
                </Button>
              )}
              {canCancel && (
                <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
                  <XCircle className="h-4 w-4" />
                  Hủy đơn
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="space-y-5">
        <Card>
          <CardBody>
            <StatusStepper status={order.status} />
          </CardBody>
        </Card>

        {order.status === OrderStatus.COMPLETED && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4">
            <p className="flex items-center gap-2 text-sm text-emerald-800">
              <Star className="h-4 w-4" />
              Đơn đã hoàn tất. Bạn thấy món ăn thế nào?
            </p>
            <Link to={`/customer/restaurants/${order.restaurantId}`}>
              <Button variant="outline" size="sm">
                Viết đánh giá
              </Button>
            </Link>
          </div>
        )}

        <Card>
          <CardHeader title="Chi tiết món" subtitle={`${order.items.length} món`} />
          <CardBody>
            <ul className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <li key={item.menuItemId} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {item.name} <span className="text-slate-400">× {item.quantity}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-slate-500">{formatVnd(item.unitMinor)} / món</p>
                  </div>
                  <span className="shrink-0 font-semibold text-slate-800">
                    {formatVnd(item.unitMinor * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-base font-medium text-slate-700">Tổng cộng</span>
              <span className="text-xl font-bold text-brand-600">{formatVnd(order.totalMinor)}</span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Thông tin đơn" />
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-start justify-between gap-4">
              <span className="text-slate-500">Trạng thái</span>
              <Badge tone={STATUS_META[order.status].tone} dot>
                {STATUS_META[order.status].label}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Thanh toán</span>
              <span className="flex items-center gap-1.5 text-slate-800">
                {order.paymentMethod === PaymentMethod.VNPAY ? (
                  <CreditCard className="h-4 w-4 text-slate-400" />
                ) : (
                  <Banknote className="h-4 w-4 text-slate-400" />
                )}
                {order.paymentMethod === PaymentMethod.VNPAY ? 'VNPay' : 'COD'}
                {order.paymentMethod === PaymentMethod.VNPAY &&
                  order.status !== OrderStatus.CANCELLED && (
                    <Badge tone={order.status === OrderStatus.PENDING ? 'amber' : 'emerald'} dot>
                      {order.status === OrderStatus.PENDING ? 'Chờ thanh toán' : 'Đã thanh toán'}
                    </Badge>
                  )}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-slate-500">Địa chỉ giao</span>
              <span className="flex items-center gap-1.5 text-right text-slate-800">
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                {order.deliveryAddress}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Nhà hàng</span>
              <Link
                to={`/customer/restaurants/${order.restaurantId}`}
                className="font-mono text-xs text-brand-600 hover:underline"
              >
                #{shortId(order.restaurantId)}
              </Link>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Mã giỏ hàng</span>
              <span className="font-mono text-xs text-slate-600">#{shortId(order.cartId)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Tạo lúc</span>
              <span className="text-slate-800">{formatDateTime(order.createdAt)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500">Cập nhật</span>
              <span className="text-slate-800">{formatDateTime(order.updatedAt)}</span>
            </div>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Hủy đơn hàng?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)}>
              Giữ đơn
            </Button>
            <Button variant="danger" size="sm" loading={cancelling} onClick={cancel}>
              Hủy đơn
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Bạn có chắc muốn hủy đơn <span className="font-mono">#{shortId(order.id)}</span>? Hành động
          này không thể hoàn tác.
        </p>
      </Modal>
    </div>
  );
}
