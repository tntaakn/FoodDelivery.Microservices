import { ArrowLeft, MapPin, Minus, Plus, ShoppingCart, Star, Store } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LoadingBlock,
  PageHeader,
  Rating,
  Textarea,
} from '@/components/ui';
import { formatRelative } from '@/lib/format';
import { formatVnd } from '@/lib/money';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';
import type { MenuItemView, MenuView, RestaurantListItem, Review } from '@/lib/types';

function MenuItemRow({
  item,
  restaurantId,
}: {
  item: MenuItemView;
  restaurantId: string;
}) {
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const refreshCart = useStore((s) => s.refreshCart);

  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);

  const add = async () => {
    setAdding(true);
    try {
      await client.addItemToCart(restaurantId, item.id, qty);
      await refreshCart();
      toast('success', `Đã thêm ${qty} × ${item.name} vào giỏ.`);
      setQty(1);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-slate-900">{item.name}</p>
          {!item.isAvailable && <Badge tone="rose">Hết hàng</Badge>}
        </div>
        {item.description && (
          <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{item.description}</p>
        )}
        <p className="mt-1 text-sm font-semibold text-brand-600">{formatVnd(item.priceMinor)}</p>
      </div>

      {item.isAvailable && (
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-300">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              disabled={qty <= 1 || adding}
              className="flex h-9 w-9 items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Giảm"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center text-sm font-medium text-slate-800">{qty}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(99, q + 1))}
              disabled={adding}
              className="flex h-9 w-9 items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Tăng"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <Button size="sm" loading={adding} onClick={add}>
            <ShoppingCart className="h-4 w-4" />
            Thêm
          </Button>
        </div>
      )}
    </div>
  );
}

function ReviewsSection({ restaurantId }: { restaurantId: string }) {
  const client = useStore((s) => s.client);
  const auth = useStore((s) => s.auth);
  const toast = useStore((s) => s.toast);
  const mode = useStore((s) => s.mode);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReviews(await client.listReviews(restaurantId));
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, restaurantId, toast]);

  useEffect(() => {
    void load();
  }, [load, mode]);

  const { avg, count } = useMemo(() => {
    if (reviews.length === 0) return { avg: 0, count: 0 };
    const total = reviews.reduce((acc, r) => acc + r.rating, 0);
    return { avg: total / reviews.length, count: reviews.length };
  }, [reviews]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    if (!comment.trim()) {
      toast('error', 'Vui lòng nhập nhận xét.');
      return;
    }
    setSubmitting(true);
    try {
      await client.addReview({
        restaurantId,
        customerId: auth.sub,
        customerName: auth.name,
        rating,
        comment: comment.trim(),
      });
      setComment('');
      setRating(5);
      toast('success', 'Cảm ơn bạn đã đánh giá!');
      await load();
    } catch (err) {
      if (isApiError(err)) toast('error', err.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Đánh giá"
        subtitle={
          count > 0
            ? `${count} đánh giá từ khách hàng`
            : 'Chưa có đánh giá nào — hãy là người đầu tiên!'
        }
        action={
          count > 0 ? (
            <div className="flex items-center gap-2">
              <Rating value={Math.round(avg)} />
              <span className="text-sm font-semibold text-slate-700">{avg.toFixed(1)}</span>
            </div>
          ) : undefined
        }
      />
      <CardBody className="space-y-5">
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-600">Đánh giá của bạn:</span>
            <Rating value={rating} onChange={setRating} size={20} />
          </div>
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Chia sẻ cảm nhận về món ăn và dịch vụ…"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={submitting}>
              Gửi đánh giá
            </Button>
          </div>
        </form>

        {loading ? (
          <LoadingBlock label="Đang tải đánh giá…" />
        ) : reviews.length === 0 ? (
          <EmptyState
            icon={<Star className="h-8 w-8" />}
            title="Chưa có đánh giá"
            description="Đặt món và để lại đánh giá đầu tiên cho nhà hàng này."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {reviews.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800">{r.customerName}</span>
                  <span className="text-xs text-slate-400">{formatRelative(r.createdAt)}</span>
                </div>
                <Rating value={r.rating} className="mt-1" />
                {r.comment && <p className="mt-1 text-sm text-slate-600">{r.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export function RestaurantMenuPage() {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const client = useStore((s) => s.client);
  const toast = useStore((s) => s.toast);
  const mode = useStore((s) => s.mode);

  const [menus, setMenus] = useState<MenuView[]>([]);
  const [restaurant, setRestaurant] = useState<RestaurantListItem | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const [menuList, restaurants] = await Promise.all([
        client.getMenus(restaurantId),
        client.listRestaurants(),
      ]);
      setMenus(menuList);
      setRestaurant(restaurants.find((r) => r.id === restaurantId) ?? null);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      setLoading(false);
    }
  }, [client, restaurantId, toast]);

  useEffect(() => {
    void load();
  }, [load, mode]);

  const backLink = (
    <Link
      to="/customer"
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-700"
    >
      <ArrowLeft className="h-4 w-4" />
      Tất cả nhà hàng
    </Link>
  );

  if (loading) {
    return (
      <div>
        {backLink}
        <LoadingBlock label="Đang tải thực đơn…" />
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div>
        {backLink}
        <EmptyState
          icon={<Store className="h-10 w-10" />}
          title="Không tìm thấy nhà hàng"
          description="Nhà hàng này không tồn tại hoặc đã bị gỡ."
          action={
            <Link to="/customer">
              <Button variant="outline" size="sm">
                Về danh sách
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      {backLink}

      <PageHeader
        icon={<Store className="h-5 w-5" />}
        title={restaurant.name}
        subtitle={restaurant.address ?? undefined}
        actions={
          restaurant.isActive ? (
            <Badge tone="emerald" dot>
              Đang mở
            </Badge>
          ) : (
            <Badge tone="slate" dot>
              Tạm đóng
            </Badge>
          )
        }
      />

      {restaurant.address && (
        <p className="mb-5 flex items-center gap-2 text-sm text-slate-500">
          <MapPin className="h-4 w-4 text-slate-400" />
          {restaurant.address}
        </p>
      )}

      <div className="space-y-5">
        {menus.length === 0 ? (
          <EmptyState
            icon={<Store className="h-10 w-10" />}
            title="Chưa có thực đơn"
            description="Nhà hàng này chưa cập nhật món ăn nào."
          />
        ) : (
          menus.map((menu) => (
            <Card key={menu.id}>
              <CardHeader title={menu.name} subtitle={`${menu.items.length} món`} />
              <CardBody>
                {menu.items.length === 0 ? (
                  <p className="py-2 text-sm text-slate-400">Chưa có món trong thực đơn này.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {menu.items.map((item) => (
                      <MenuItemRow key={item.id} item={item} restaurantId={restaurant.id} />
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          ))
        )}

        <ReviewsSection restaurantId={restaurant.id} />
      </div>
    </div>
  );
}
