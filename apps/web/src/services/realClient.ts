import { signJwtHS256 } from '@/lib/jwt';
import {
  type AdminOrderView,
  type CartView,
  type CreateMenuDto,
  type CreateMenuItemDto,
  type CreateRestaurantDto,
  type MenuView,
  type OrderDetailView,
  type PaymentMethod,
  type OrderStatus,
  type OrderSummaryView,
  type RestaurantListItem,
} from '@/lib/types';
import { apiError, type ApiRuntime } from './context';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method: Method;
  path: string;
  body?: unknown;
  /** Protected routes need a signed JWT (cart, orders, restaurant writes). */
  auth?: boolean;
}

/** Map a gateway path to the downstream service node id (for the topology). */
function serviceFor(path: string): string {
  if (path.startsWith('/api/v1/cart')) return 'cart';
  if (path.startsWith('/api/v1/orders')) return 'order';
  if (path.startsWith('/api/v1/payments')) return 'payment';
  return 'restaurant';
}

/**
 * Talks to the real api-gateway. Only covers the endpoints the
 * backend actually implements. Reviews remain in the frontend-only extension
 * layer until a restaurant review backend is introduced.
 */
export class RealClient {
  constructor(private readonly rt: ApiRuntime) {}

  private async request<T>({ method, path, body, auth }: RequestOptions): Promise<T> {
    const base = this.rt.getGatewayUrl().replace(/\/+$/, '');
    const url = `${base}${path}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (auth) {
      const user = this.rt.getAuth();
      if (!user) throw apiError(401, 'Unauthorized', 'Cần đăng nhập để ký JWT.');
      try {
        const token = await signJwtHS256(
          { sub: user.sub, email: user.email, roles: user.roles },
          this.rt.getJwtSecret(),
        );
        headers.Authorization = `Bearer ${token}`;
      } catch {
        throw apiError(500, 'JWT Error', 'Không ký được JWT — kiểm tra JWT secret trong Cài đặt.');
      }
    }

    const started = performance.now();
    let res: Response;
    try {
      this.rt.pulse('gateway');
      res = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      const durationMs = Math.round(performance.now() - started);
      this.rt.setServiceStatus('gateway', 'down');
      this.rt.log({
        kind: 'http',
        source: 'web',
        target: 'gateway',
        method,
        path,
        label: `${method} ${path}`,
        ok: false,
        durationMs,
        detail: `Không kết nối được gateway (${(e as Error).message}). Đã bật service chưa?`,
      });
      throw apiError(0, 'Network Error', `Không kết nối được api-gateway tại ${base}. Hãy chắc chắn gateway đang chạy và CORS cho phép origin này.`);
    }

    const durationMs = Math.round(performance.now() - started);
    const text = await res.text();
    const parsed = text ? safeJson(text) : undefined;

    this.rt.setServiceStatus('gateway', res.ok ? 'up' : 'degraded');
    this.rt.log({
      kind: 'http',
      source: 'web',
      target: 'gateway',
      method,
      path,
      label: `${method} ${path}`,
      status: res.status,
      ok: res.ok,
      durationMs,
      detail: auth ? 'Authorization: Bearer <JWT HS256>' : 'public',
      payload: parsed,
    });
    // Show the gateway routing the request onward.
    const svc = serviceFor(path);
    this.rt.setServiceStatus(svc, res.ok ? 'up' : 'degraded');
    this.rt.pulse(svc);
    this.rt.log({
      kind: 'route',
      source: 'gateway',
      target: svc,
      label: `proxy → ${svc}-service`,
      ok: res.ok,
      status: res.status,
    });

    if (!res.ok) {
      const message =
        (parsed && typeof parsed === 'object' && 'message' in parsed
          ? String((parsed as { message: unknown }).message)
          : undefined) ?? `Lỗi ${res.status}`;
      const error =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : 'Error';
      throw apiError(res.status, error, message);
    }

    return parsed as T;
  }

  /* restaurant-service */
  listRestaurants() {
    return this.request<RestaurantListItem[]>({ method: 'GET', path: '/api/v1/restaurants' });
  }
  getMenus(restaurantId: string) {
    return this.request<MenuView[]>({ method: 'GET', path: `/api/v1/restaurants/${restaurantId}/menus` });
  }
  createRestaurant(dto: CreateRestaurantDto) {
    return this.request<{ id: string }>({ method: 'POST', path: '/api/v1/restaurants', body: dto, auth: true });
  }
  createMenu(restaurantId: string, dto: CreateMenuDto) {
    return this.request<{ id: string }>({ method: 'POST', path: `/api/v1/restaurants/${restaurantId}/menus`, body: dto, auth: true });
  }
  createMenuItem(restaurantId: string, menuId: string, dto: CreateMenuItemDto) {
    return this.request<{ id: string }>({ method: 'POST', path: `/api/v1/restaurants/${restaurantId}/menus/${menuId}/items`, body: dto, auth: true });
  }
  updateMenuItemPrice(restaurantId: string, menuId: string, itemId: string, priceMinor: number) {
    return this.request<{ id: string }>({ method: 'PATCH', path: `/api/v1/restaurants/${restaurantId}/menus/${menuId}/items/${itemId}/price`, body: { priceMinor }, auth: true });
  }
  updateMenuItemAvailability(restaurantId: string, menuId: string, itemId: string, isAvailable: boolean) {
    return this.request<void>({ method: 'PATCH', path: `/api/v1/restaurants/${restaurantId}/menus/${menuId}/items/${itemId}/availability`, body: { isAvailable }, auth: true });
  }

  /* cart-service */
  getCart() {
    return this.request<CartView>({ method: 'GET', path: '/api/v1/cart', auth: true });
  }
  addItemToCart(restaurantId: string, menuItemId: string, quantity: number) {
    return this.request<CartView>({ method: 'POST', path: '/api/v1/cart/items', body: { restaurantId, menuItemId, quantity }, auth: true });
  }
  removeCartItem(menuItemId: string) {
    return this.request<CartView>({ method: 'DELETE', path: `/api/v1/cart/items/${menuItemId}`, auth: true });
  }
  clearCart() {
    return this.request<CartView>({ method: 'DELETE', path: '/api/v1/cart', auth: true });
  }
  checkout(deliveryAddress: string, paymentMethod: PaymentMethod) {
    return this.request<{
      cartId: string;
      paymentMethod: PaymentMethod;
      status: 'CHECKOUT_INITIATED';
    }>({
      method: 'POST',
      path: '/api/v1/cart/checkout',
      body: { deliveryAddress, paymentMethod },
      auth: true,
    });
  }

  /* order-service */
  listOrders() {
    return this.request<OrderSummaryView[]>({ method: 'GET', path: '/api/v1/orders', auth: true });
  }
  getOrder(orderId: string) {
    return this.request<OrderDetailView>({ method: 'GET', path: `/api/v1/orders/${orderId}`, auth: true });
  }
  updateOrderStatus(orderId: string, status: OrderStatus) {
    return this.request<unknown>({ method: 'PATCH', path: `/api/v1/orders/${orderId}/status`, body: { status }, auth: true });
  }
  listOrdersByRestaurant(restaurantId: string) {
    return this.request<AdminOrderView[]>({ method: 'GET', path: `/api/v1/orders/restaurant/${restaurantId}`, auth: true });
  }
  listDeliveries() {
    return this.request<AdminOrderView[]>({ method: 'GET', path: '/api/v1/orders/deliveries/active', auth: true });
  }
  assignDelivery(orderId: string, shipperName: string) {
    return this.request<AdminOrderView>({ method: 'PATCH', path: `/api/v1/orders/${orderId}/assignment`, body: { shipperName }, auth: true });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
