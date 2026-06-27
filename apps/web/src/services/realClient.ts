import {
  type AdminOrderView,
  type CartView,
  type ChatMessageView,
  type ConversationView,
  type CreateMenuDto,
  type CreateMenuItemDto,
  type CreateRestaurantDto,
  type MenuView,
  type OrderDetailView,
  type PaymentMethod,
  type OrderStatus,
  type UpdateStatusResult,
  type OrderSummaryView,
  type RestaurantListItem,
  type UserProfileView,
} from '@/lib/types';
import { shouldRefreshAccessToken } from '@/lib/keycloak';
import { apiError, type ApiRuntime } from './context';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method: Method;
  path: string;
  body?: unknown;
  /** Protected routes need a Keycloak access token. */
  auth?: boolean;
}

/** Map a gateway path to the downstream service node id (for the topology). */
function serviceFor(path: string): string {
  if (path.startsWith('/api/v1/cart')) return 'cart';
  if (path.startsWith('/api/v1/orders')) return 'order';
  if (path.startsWith('/api/v1/payments')) return 'payment';
  if (path.startsWith('/api/v1/chats')) return 'chat';
  if (path.startsWith('/api/v1/users')) return 'user-profile';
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
    let authDetail = 'public';
    let sentToken: string | undefined;

    if (auth) {
      const user = await this.getAuthForRequest();
      if (!user) throw apiError(401, 'Unauthorized', 'Cần đăng nhập.');
      if (user.accessToken) {
        sentToken = user.accessToken;
        headers.Authorization = `Bearer ${user.accessToken}`;
        authDetail = 'Authorization: Bearer <Keycloak JWT>';
      } else {
        throw apiError(401, 'Unauthorized', 'Phiên hiện tại không có Keycloak access token. Hãy đăng nhập lại.');
      }
    }

    const started = performance.now();
    let res: Response;
    const send = () =>
      fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    try {
      this.rt.pulse('gateway');
      res = await send();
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

    if (auth && res.status === 401 && this.rt.getAuth()?.refreshToken) {
      const refreshed = await this.rt.refreshAuth();
      // Only retry when refresh produced a genuinely new token. A transient
      // refresh failure returns the same (stale) session, and retrying with the
      // same token would just 401 again.
      if (refreshed?.accessToken && refreshed.accessToken !== sentToken) {
        headers.Authorization = `Bearer ${refreshed.accessToken}`;
        authDetail = 'Authorization: Bearer <refreshed Keycloak JWT>';
        try {
          this.rt.pulse('gateway');
          res = await send();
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
      }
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
      detail: authDetail,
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

  private async getAuthForRequest(): Promise<ReturnType<ApiRuntime['getAuth']>> {
    const user = this.rt.getAuth();
    if (!user) return null;
    if (user.refreshToken && shouldRefreshAccessToken(user)) {
      // The store de-duplicates concurrent refreshes into one in-flight request.
      return this.rt.refreshAuth();
    }
    return user;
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
    return this.request<UpdateStatusResult>({ method: 'PATCH', path: `/api/v1/orders/${orderId}/status`, body: { status }, auth: true });
  }
  listOrdersByRestaurant(restaurantId: string) {
    return this.request<AdminOrderView[]>({ method: 'GET', path: `/api/v1/orders/restaurant/${restaurantId}`, auth: true });
  }
  listDeliveries(scope: 'available' | 'mine' = 'available') {
    return this.request<AdminOrderView[]>({ method: 'GET', path: `/api/v1/orders/deliveries/active?scope=${scope}`, auth: true });
  }
  assignDelivery(orderId: string, shipperName: string) {
    return this.request<AdminOrderView>({ method: 'PATCH', path: `/api/v1/orders/${orderId}/assignment`, body: { shipperName }, auth: true });
  }

  /* user-profile-service */
  getMyProfile() {
    return this.request<UserProfileView>({ method: 'GET', path: '/api/v1/users/me', auth: true });
  }

  /* chat-service */
  listConversations(params?: { orderId?: string; restaurantId?: string }) {
    const search = new URLSearchParams();
    if (params?.orderId) search.set('orderId', params.orderId);
    if (params?.restaurantId) search.set('restaurantId', params.restaurantId);
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return this.request<ConversationView[]>({ method: 'GET', path: `/api/v1/chats/conversations${suffix}`, auth: true });
  }
  listMessages(conversationId: string) {
    return this.request<ChatMessageView[]>({ method: 'GET', path: `/api/v1/chats/conversations/${conversationId}/messages`, auth: true });
  }
  sendMessage(conversationId: string, body: string, senderName?: string) {
    return this.request<ChatMessageView>({
      method: 'POST',
      path: `/api/v1/chats/conversations/${conversationId}/messages`,
      body: { body, senderName },
      auth: true,
    });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
