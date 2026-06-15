import { ShoppingCart, Store, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
import type { CartView } from '@/lib/types';

export function CartPage() {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const mode = useStore((s) => s.mode);
  const refreshCart = useStore((s) => s.refreshCart);
  const setCart = useStore((s) => s.setCart);
  const navigate = useNavigate();

  const [cart, setLocalCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [address, setAddress] = useState('');
  const [addressError, setAddressError] = useState<string | undefined>();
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
  }, [load, mode]);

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

  const checkout = async () => {
    if (!address.trim()) {
      setAddressError('Vui lòng nhập địa chỉ giao hàng.');
      return;
    }
    setAddressError(undefined);
    setCheckingOut(true);
    try {
      const res = await client.checkout(address.trim());
      await refreshCart();
      setLocalCart({ restaurantId: null, items: [], totalMinor: 0 });
      toast('success', 'Đặt hàng thành công!');
      navigate(res.orderId ? `/customer/orders/${res.orderId}` : '/customer/orders');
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
