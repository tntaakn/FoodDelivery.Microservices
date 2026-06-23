import { Banknote, CreditCard, ShoppingCart, Store, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  LoadingBlock,
  PageHeader,
  Textarea,
} from '@/components/ui';
import { formatVnd } from '@/lib/money';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import { PaymentMethod } from '@/lib/types';
import type { CartView, OrderSummaryView, PaymentMethod as PaymentMethodT } from '@/lib/types';

const CHECKOUT_ORDER_POLL_ATTEMPTS = 10;
const CHECKOUT_ORDER_POLL_MS = 700;

export function CartPage() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const refreshCart = useStore((s) => s.refreshCart);
  const setCart = useStore((s) => s.setCart);
  const navigate = useNavigate();

  const [cart, setLocalCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [address, setAddress] = useState('');
  const [addressError, setAddressError] = useState<string | undefined>();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodT>(PaymentMethod.COD);
  const [checkingOut, setCheckingOut] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const apply = useCallback(
    (next: CartView) => {
      setLocalCart(next);
      setCart(next);
    },
    [setCart],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      apply(await client.getCart());
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, toast, apply]);

  useEffect(() => {
    void load();
  }, [load]);

  const removeItem = async (menuItemId: string) => {
    setBusyItem(menuItemId);
    try {
      apply(await client.removeCartItem(menuItemId));
      await refreshCart();
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setBusyItem(null);
    }
  };

  const clear = async () => {
    setClearing(true);
    try {
      apply(await client.clearCart());
      await refreshCart();
      toast('info', 'Đã xóa giỏ hàng.');
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setClearing(false);
    }
  };

  const waitForCheckoutOrder = useCallback(
    async (cartId: string, needsPaymentUrl: boolean): Promise<OrderSummaryView | null> => {
      for (let attempt = 0; attempt < CHECKOUT_ORDER_POLL_ATTEMPTS; attempt += 1) {
        const orders = await client.listOrders();
        const order = orders.find((o) => o.cartId === cartId);
        if (order && (!needsPaymentUrl || order.paymentUrl)) return order;
        await sleep(CHECKOUT_ORDER_POLL_MS);
      }
      return null;
    },
    [client],
  );

  const checkout = async () => {
    if (!address.trim()) {
      setAddressError('Vui lòng nhập địa chỉ giao hàng.');
      return;
    }
    setAddressError(undefined);
    setCheckingOut(true);
    try {
      const res = await client.checkout(address.trim(), paymentMethod);
      await refreshCart();
      setLocalCart({ restaurantId: null, items: [], totalMinor: 0 });
      const order = await waitForCheckoutOrder(
        res.cartId,
        res.paymentMethod === PaymentMethod.VNPAY,
      );

      if (res.paymentMethod === PaymentMethod.VNPAY) {
        if (order?.paymentUrl) {
          toast('info', 'Đang chuyển sang VNPay...');
          window.location.assign(order.paymentUrl);
          return;
        }
        toast('info', 'Đơn đã tạo, đường dẫn VNPay sẽ sẵn sàng trong giây lát.');
        navigate(order ? `/customer/orders/${order.id}` : '/customer/orders');
        return;
      }

      toast('success', 'Đặt hàng thành công!');
      navigate(order ? `/customer/orders/${order.id}` : '/customer/orders');
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setCheckingOut(false);
    }
  };

  const empty = !cart || cart.items.length === 0;

  return (
    <div>
      <PageHeader
        icon={<ShoppingCart className="h-5 w-5" />}
        title="Giỏ hàng"
        subtitle="Xem lại các món trước khi đặt hàng."
      />

      {loading ? (
        <LoadingBlock label="Đang tải giỏ hàng…" />
      ) : empty ? (
        <EmptyState
          icon={<ShoppingCart className="h-10 w-10" />}
          title="Giỏ hàng trống"
          description="Hãy chọn vài món ngon từ các nhà hàng nhé."
          action={
            <Link to="/customer">
              <Button>
                <Store className="h-4 w-4" />
                Khám phá nhà hàng
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader
                title="Món đã chọn"
                subtitle={`${cart.items.length} món`}
                action={
                  <Button variant="ghost" size="sm" loading={clearing} onClick={clear}>
                    <Trash2 className="h-4 w-4" />
                    Xóa giỏ
                  </Button>
                }
              />
              <CardBody>
                <ul className="divide-y divide-slate-100">
                  {cart.items.map((item) => (
                    <li key={item.menuItemId} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="mt-0.5 text-sm text-slate-500">
                          {formatVnd(item.unitMinor)} × {item.quantity}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-semibold text-slate-800">
                          {formatVnd(item.lineTotalMinor)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.menuItemId)}
                          disabled={busyItem === item.menuItemId}
                          className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                          aria-label={`Xóa ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>

          <div>
            <Card className="lg:sticky lg:top-4">
              <CardHeader title="Thanh toán" />
              <CardBody className="space-y-4">
                <div className="flex items-center justify-between text-base">
                  <span className="text-slate-600">Tổng cộng</span>
                  <span className="text-xl font-bold text-brand-600">
                    {formatVnd(cart.totalMinor)}
                  </span>
                </div>

                <Field label="Địa chỉ giao hàng" required error={addressError}>
                  <Textarea
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      if (addressError) setAddressError(undefined);
                    }}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện…"
                  />
                </Field>

                <Field label="Phương thức thanh toán" required>
                  <div className="grid grid-cols-2 gap-2">
                    <PaymentOption
                      active={paymentMethod === PaymentMethod.COD}
                      icon={<Banknote className="h-4 w-4" />}
                      label="COD"
                      onClick={() => setPaymentMethod(PaymentMethod.COD)}
                    />
                    <PaymentOption
                      active={paymentMethod === PaymentMethod.VNPAY}
                      icon={<CreditCard className="h-4 w-4" />}
                      label="VNPay"
                      onClick={() => setPaymentMethod(PaymentMethod.VNPAY)}
                    />
                  </div>
                </Field>

                <Button block loading={checkingOut} onClick={checkout}>
                  Đặt hàng
                </Button>
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function PaymentOption({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={[
        'flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors',
        active
          ? 'border-brand-500 bg-brand-50 text-brand-700'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
      ].join(' ')}
    >
      {icon}
      {label}
    </button>
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
