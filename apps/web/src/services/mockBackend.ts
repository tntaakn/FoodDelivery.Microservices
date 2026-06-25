import { CART_CHECKOUT_QUEUE, EVENT_PATTERNS, PAYMENT_COMPLETED_QUEUE } from '@/lib/constants';
import { uuid } from '@/lib/ids';
import { sumLines } from '@/lib/money';
import {
  type CartView,
  type CreateMenuDto,
  type CreateMenuItemDto,
  type CreateRestaurantDto,
  type MenuView,
  type OrderDetailView,
  PaymentMethod,
  type PaymentMethod as PaymentMethodT,
  OrderStatus as Status,
  type OrderSummaryView,
  type RestaurantListItem,
  type Review,
} from '@/lib/types';
import { buildSeedState } from '@/data/seed';
import { apiError, type ApiRuntime } from './context';
import { type ActivityInput, delay } from './eventLog';
import type { MockCart, MockOrder, MockState } from './mockTypes';

const MAX_LINE_QUANTITY = 100;
const MAX_MONEY_MINOR = 2_000_000_000;

/**
 * In-browser simulation of the whole backend (gateway + 3 services + RabbitMQ +
 * Redis + Postgres). Faithfully reproduces the real API contracts AND the
 * service-to-service interactions, logging every hop so the System panel can
 * visualize the flow. The app currently keeps it only for skipped frontend-only
 * extensions such as reviews.
 */
export class MockBackend {
  private state: MockState = buildSeedState();
  constructor(private readonly rt: ApiRuntime) {}

  reset(): void {
    this.state = buildSeedState();
    this.rt.log({
      kind: 'system',
      source: 'web',
      target: 'web',
      label: 'Đã nạp lại dữ liệu demo (seed)',
      ok: true,
    });
  }

  /* ── logging helpers ──────────────────────────────────────────────────── */

  private async hop(
    input: ActivityInput,
    pulseNodes: string[] = [],
    pause = 60,
  ): Promise<void> {
    this.rt.log(input);
    for (const n of pulseNodes) this.rt.pulse(n);
    if (pause > 0) await delay(pause);
  }

  private cartOf(userId: string): MockCart {
    if (!this.state.carts[userId]) {
      this.state.carts[userId] = { restaurantId: null, items: [] };
    }
    return this.state.carts[userId];
  }

  private toCartView(cart: MockCart): CartView {
    return {
      restaurantId: cart.restaurantId,
      items: cart.items.map((it) => ({
        menuItemId: it.menuItemId,
        name: it.name,
        unitMinor: it.unitMinor,
        quantity: it.quantity,
        lineTotalMinor: it.unitMinor * it.quantity,
      })),
      totalMinor: sumLines(cart.items),
    };
  }

  /* ── restaurant-service ───────────────────────────────────────────────── */

  async listRestaurants(): Promise<RestaurantListItem[]> {
    await this.hop({ kind: 'http', source: 'web', target: 'gateway', label: 'GET /api/v1/restaurants', method: 'GET', path: '/api/v1/restaurants', ok: true }, ['gateway']);
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'SELECT restaurants', ok: true }, ['restaurant-db'], 0);
    return this.state.restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      phone: r.phone,
      isActive: r.isActive,
    }));
  }

  async getMenus(restaurantId: string): Promise<MenuView[]> {
    await this.hop({ kind: 'http', source: 'web', target: 'gateway', label: `GET /restaurants/${restaurantId.slice(0, 8)}/menus`, method: 'GET', path: `/api/v1/restaurants/${restaurantId}/menus`, ok: true }, ['gateway']);
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'SELECT menus + items', ok: true }, ['restaurant-db'], 0);
    return this.state.menus
      .filter((m) => m.restaurantId === restaurantId)
      .map((m) => ({
        id: m.id,
        name: m.name,
        items: m.items.map((it) => ({ ...it })),
      }));
  }

  async createRestaurant(dto: CreateRestaurantDto): Promise<{ id: string }> {
    await this.requireAuthHop('POST', '/api/v1/restaurants');
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'INSERT restaurant', ok: true }, ['restaurant-db'], 0);
    const id = uuid();
    this.state.restaurants.unshift({
      id,
      name: dto.name,
      address: dto.address ?? null,
      phone: dto.phone ?? null,
      isActive: true,
      ownerId: this.rt.getAuth()?.sub ?? null,
    });
    return { id };
  }

  async createMenu(restaurantId: string, dto: CreateMenuDto): Promise<{ id: string }> {
    await this.requireAuthHop('POST', `/api/v1/restaurants/${restaurantId}/menus`);
    if (!this.state.restaurants.some((r) => r.id === restaurantId)) {
      throw apiError(404, 'Not Found', 'Không tìm thấy nhà hàng.');
    }
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'INSERT menu', ok: true }, ['restaurant-db'], 0);
    const id = uuid();
    this.state.menus.push({ id, restaurantId, name: dto.name, items: [] });
    return { id };
  }

  async createMenuItem(
    restaurantId: string,
    menuId: string,
    dto: CreateMenuItemDto,
  ): Promise<{ id: string }> {
    await this.requireAuthHop('POST', `/api/v1/restaurants/${restaurantId}/menus/${menuId}/items`);
    const menu = this.state.menus.find((m) => m.id === menuId && m.restaurantId === restaurantId);
    if (!menu) throw apiError(404, 'Not Found', 'Không tìm thấy thực đơn thuộc nhà hàng này.');
    if (!Number.isInteger(dto.priceMinor) || dto.priceMinor < 0 || dto.priceMinor > MAX_MONEY_MINOR) {
      throw apiError(400, 'Bad Request', 'Giá phải là số nguyên không âm và trong giới hạn cho phép.');
    }
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'INSERT menu_item', ok: true }, ['restaurant-db'], 0);
    const id = uuid();
    menu.items.push({
      id,
      name: dto.name,
      description: dto.description ?? null,
      priceMinor: dto.priceMinor,
      isAvailable: dto.isAvailable ?? true,
    });
    return { id };
  }

  async updateMenuItemPrice(
    restaurantId: string,
    menuId: string,
    itemId: string,
    priceMinor: number,
  ): Promise<{ id: string }> {
    await this.requireAuthHop('PATCH', `/api/v1/restaurants/${restaurantId}/menus/${menuId}/items/${itemId}/price`);
    const menu = this.state.menus.find((m) => m.id === menuId && m.restaurantId === restaurantId);
    const item = menu?.items.find((it) => it.id === itemId);
    if (!menu || !item) throw apiError(404, 'Not Found', 'Không tìm thấy món thuộc thực đơn/nhà hàng này.');
    if (!Number.isInteger(priceMinor) || priceMinor < 0 || priceMinor > MAX_MONEY_MINOR) {
      throw apiError(400, 'Bad Request', 'Giá phải là số nguyên không âm và trong giới hạn cho phép.');
    }
    await this.hop({ kind: 'route', source: 'gateway', target: 'restaurant', label: 'proxy → restaurant-service', ok: true }, ['restaurant']);
    await this.hop({ kind: 'db', source: 'restaurant', target: 'restaurant-db', label: 'UPDATE menu_item price', ok: true }, ['restaurant-db'], 40);
    const old = item.priceMinor;
    item.priceMinor = priceMinor;
    // Extended: a price change publishes MenuItemUpdatedEvent (deferred in backend).
    await this.hop(
      {
        kind: 'event',
        source: 'restaurant',
        target: 'rabbitmq',
        label: `publish ${EVENT_PATTERNS.MENU_ITEM_UPDATED}`,
        ok: true,
        detail: `${item.name}: ${old} → ${priceMinor} VND (event mở rộng, backend chưa wire)`,
        payload: { eventId: uuid(), restaurantId, menuItemId: itemId, oldUnitMinor: old, newUnitMinor: priceMinor, isAvailable: item.isAvailable },
      },
      ['rabbitmq'],
    );
    return { id: itemId };
  }

  /* ── cart-service ─────────────────────────────────────────────────────── */

  async getCart(userId: string): Promise<CartView> {
    await this.requireAuthHop('GET', '/api/v1/cart');
    await this.hop({ kind: 'route', source: 'gateway', target: 'cart', label: 'proxy → cart-service', ok: true }, ['cart']);
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: `GET food_delivery:cart:${userId.slice(0, 6)}`, ok: true }, ['redis'], 0);
    return this.toCartView(this.cartOf(userId));
  }

  async addItemToCart(
    userId: string,
    restaurantId: string,
    menuItemId: string,
    quantity: number,
  ): Promise<CartView> {
    await this.requireAuthHop('POST', '/api/v1/cart/items');
    await this.hop({ kind: 'route', source: 'gateway', target: 'cart', label: 'proxy → cart-service', ok: true }, ['cart']);

    // East-west call to restaurant-service for the authoritative price/name.
    await this.hop({ kind: 'http', source: 'cart', target: 'restaurant', label: 'east-west: resolve giá/tên món', ok: true, detail: 'cart-service KHÔNG tin tiền từ client' }, ['restaurant']);
    const menu = this.state.menus.find((m) => m.restaurantId === restaurantId && m.items.some((it) => it.id === menuItemId));
    const item = menu?.items.find((it) => it.id === menuItemId);
    if (!item) throw apiError(404, 'Not Found', 'Không tìm thấy món trong nhà hàng này.');
    if (!item.isAvailable) throw apiError(409, 'Conflict', `Món "${item.name}" hiện đã hết.`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      throw apiError(400, 'Bad Request', `Số lượng phải từ 1 đến ${MAX_LINE_QUANTITY}.`);
    }

    const cart = this.cartOf(userId);
    // Single-restaurant rule.
    if (cart.restaurantId && cart.restaurantId !== restaurantId) {
      throw apiError(400, 'Bad Request', 'Chỉ được đặt món cùng một nhà hàng trong mỗi giỏ. Hãy xóa giỏ trước.');
    }
    cart.restaurantId = restaurantId;
    const existing = cart.items.find((l) => l.menuItemId === menuItemId);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + quantity, MAX_LINE_QUANTITY);
      existing.unitMinor = item.priceMinor; // refresh latest price
      existing.name = item.name;
    } else {
      cart.items.push({ menuItemId, name: item.name, unitMinor: item.priceMinor, quantity });
    }
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: 'SETEX cart (TTL 24h)', ok: true }, ['redis'], 0);
    return this.toCartView(cart);
  }

  async removeCartItem(userId: string, menuItemId: string): Promise<CartView> {
    await this.requireAuthHop('DELETE', `/api/v1/cart/items/${menuItemId.slice(0, 8)}`);
    await this.hop({ kind: 'route', source: 'gateway', target: 'cart', label: 'proxy → cart-service', ok: true }, ['cart']);
    const cart = this.cartOf(userId);
    cart.items = cart.items.filter((l) => l.menuItemId !== menuItemId);
    if (cart.items.length === 0) cart.restaurantId = null;
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: 'SETEX cart', ok: true }, ['redis'], 0);
    return this.toCartView(cart);
  }

  async clearCart(userId: string): Promise<CartView> {
    await this.requireAuthHop('DELETE', '/api/v1/cart');
    await this.hop({ kind: 'route', source: 'gateway', target: 'cart', label: 'proxy → cart-service', ok: true }, ['cart']);
    this.state.carts[userId] = { restaurantId: null, items: [] };
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: 'DEL cart', ok: true }, ['redis'], 0);
    return this.toCartView(this.cartOf(userId));
  }

  async checkout(
    userId: string,
    customerName: string,
    deliveryAddress: string,
    paymentMethod: PaymentMethodT = PaymentMethod.COD,
  ): Promise<{ accepted: true; orderId: string; cartId: string; eventId: string }> {
    await this.requireAuthHop('POST', '/api/v1/cart/checkout');
    await this.hop({ kind: 'route', source: 'gateway', target: 'cart', label: 'proxy → cart-service', ok: true }, ['cart']);
    const cart = this.cartOf(userId);
    if (cart.items.length === 0 || !cart.restaurantId) {
      throw apiError(400, 'Bad Request', 'Giỏ hàng trống.');
    }
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: 'GET cart', ok: true }, ['redis']);

    const cartId = uuid();
    const eventId = uuid();
    const restaurant = this.state.restaurants.find((r) => r.id === cart.restaurantId);
    const totalMinor = sumLines(cart.items);
    if (totalMinor > MAX_MONEY_MINOR) {
      throw apiError(400, 'Bad Request', 'Tổng tiền vượt giới hạn cho phép.');
    }

    // Publish CartCheckoutEvent to the broker.
    await this.hop(
      {
        kind: 'event',
        source: 'cart',
        target: 'rabbitmq',
        label: `publish ${EVENT_PATTERNS.CART_CHECKOUT} → ${CART_CHECKOUT_QUEUE}`,
        ok: true,
        detail: `cartId=${cartId.slice(0, 8)} • ${cart.items.length} món • ${totalMinor} VND`,
        payload: {
          eventId,
          cartId,
          customerId: userId,
          restaurantId: cart.restaurantId,
          items: cart.items.map((l) => ({ menuItemId: l.menuItemId, name: l.name, unitMinor: l.unitMinor, quantity: l.quantity })),
          totalMinor,
          deliveryAddress,
          paymentMethod,
          occurredAt: new Date().toISOString(),
        },
      },
      ['rabbitmq'],
      120,
    );

    // order-service consumes it (manual ACK) and creates an order idempotently.
    await this.hop({ kind: 'consume', source: 'rabbitmq', target: 'order', label: `consume ${EVENT_PATTERNS.CART_CHECKOUT} (manual ack)`, ok: true }, ['order'], 80);

    const orderId = uuid();
    if (this.state.processedEventIds.has(eventId)) {
      await this.hop({ kind: 'system', source: 'order', target: 'order', label: 'eventId đã xử lý → bỏ qua (idempotent)', ok: true }, ['order'], 0);
    } else {
      this.state.processedEventIds.add(eventId);
      await this.hop({ kind: 'db', source: 'order', target: 'order-db', label: 'INSERT order + items + ProcessedEvent (1 transaction)', ok: true, detail: 'UNIQUE(cartId) + ProcessedEvent(eventId) chống trùng' }, ['order-db'], 40);
      const nowIso = new Date().toISOString();
      const order: MockOrder = {
        id: orderId,
        cartId,
        restaurantId: cart.restaurantId,
        restaurantName: restaurant?.name ?? 'Nhà hàng',
        customerId: userId,
        customerName,
        status: paymentMethod === PaymentMethod.COD ? Status.COOKING : Status.PENDING,
        paymentMethod,
        paymentUrl:
          paymentMethod === PaymentMethod.VNPAY
            ? `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?mockOrder=${encodeURIComponent(orderId)}`
            : null,
        totalMinor,
        deliveryAddress,
        items: cart.items.map((l) => ({ menuItemId: l.menuItemId, name: l.name, unitMinor: l.unitMinor, quantity: l.quantity })),
        assignedShipperId: null,
        assignedShipperName: null,
        restaurantHandoffConfirmedAt: null,
        shipperPickupConfirmedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.state.orders.unshift(order);

      if (paymentMethod === PaymentMethod.VNPAY) {
        await this.hop({ kind: 'route', source: 'order', target: 'payment', label: 'POST /payments/vnpay (internal)', ok: true }, ['payment'], 40);
        await this.hop({ kind: 'event', source: 'payment', target: 'rabbitmq', label: `publish ${EVENT_PATTERNS.PAYMENT_COMPLETED} → ${PAYMENT_COMPLETED_QUEUE}`, ok: true }, ['rabbitmq'], 80);
      }
    }

    // Cart cleared after publish (best-effort in the real service).
    this.state.carts[userId] = { restaurantId: null, items: [] };
    await this.hop({ kind: 'cache', source: 'cart', target: 'redis', label: 'DEL cart (sau publish)', ok: true }, ['redis'], 0);

    return { accepted: true, orderId, cartId, eventId };
  }

  /* ── order-service ────────────────────────────────────────────────────── */

  async listOrders(userId: string): Promise<OrderSummaryView[]> {
    await this.requireAuthHop('GET', '/api/v1/orders');
    await this.hop({ kind: 'route', source: 'gateway', target: 'order', label: 'proxy → order-service', ok: true }, ['order']);
    await this.hop({ kind: 'db', source: 'order', target: 'order-db', label: 'SELECT orders WHERE customerId (owner-scoped)', ok: true }, ['order-db'], 0);
    return this.state.orders
      .filter((o) => o.customerId === userId)
      .map((o) => ({
        id: o.id,
        cartId: o.cartId,
        restaurantId: o.restaurantId,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentUrl: o.paymentUrl,
        totalMinor: o.totalMinor,
        deliveryAddress: o.deliveryAddress,
        itemCount: o.items.reduce((n, it) => n + it.quantity, 0),
        createdAt: o.createdAt,
      }));
  }

  async getOrder(userId: string, orderId: string): Promise<OrderDetailView> {
    await this.requireAuthHop('GET', `/api/v1/orders/${orderId.slice(0, 8)}`);
    await this.hop({ kind: 'route', source: 'gateway', target: 'order', label: 'proxy → order-service', ok: true }, ['order']);
    await this.hop({ kind: 'db', source: 'order', target: 'order-db', label: 'SELECT order WHERE id AND customerId', ok: true }, ['order-db'], 0);
    const o = this.state.orders.find((x) => x.id === orderId && x.customerId === userId);
    if (!o) throw apiError(404, 'Not Found', `Không tìm thấy đơn hàng '${orderId}'.`);
    return this.toDetail(o);
  }

  /* ── reviews (skipped backend feature) ───────────────────────────────── */

  async listReviews(restaurantId: string): Promise<Review[]> {
    return this.state.reviews
      .filter((r) => r.restaurantId === restaurantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addReview(review: Omit<Review, 'id' | 'createdAt'>): Promise<Review> {
    const full: Review = { ...review, id: uuid(), createdAt: new Date().toISOString() };
    this.state.reviews.unshift(full);
    await this.hop({ kind: 'system', source: 'web', target: 'web', label: 'Thêm đánh giá (mở rộng)', ok: true }, [], 0);
    return full;
  }

  /* ── shared helpers ───────────────────────────────────────────────────── */

  private async requireAuthHop(method: string, path: string): Promise<void> {
    const auth = this.rt.getAuth();
    const ok = !!auth;
    await this.hop(
      {
        kind: 'http',
        source: 'web',
        target: 'gateway',
        label: `${method} ${path}`,
        method,
        path,
        ok,
        status: ok ? undefined : 401,
        detail: ok ? `verify JWT • x-user-id=${auth?.sub.slice(0, 8)}` : 'Thiếu/sai JWT',
      },
      ['gateway'],
    );
    if (!ok) throw apiError(401, 'Unauthorized', 'Cần đăng nhập.');
  }

  private toDetail(o: MockOrder): OrderDetailView {
    return {
      id: o.id,
      cartId: o.cartId,
      restaurantId: o.restaurantId,
      assignedShipperId: o.assignedShipperId,
      assignedShipperName: o.assignedShipperName,
      restaurantHandoffConfirmedAt: o.restaurantHandoffConfirmedAt,
      shipperPickupConfirmedAt: o.shipperPickupConfirmedAt,
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentUrl: o.paymentUrl,
      totalMinor: o.totalMinor,
      deliveryAddress: o.deliveryAddress,
      items: o.items.map((it) => ({ ...it })),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    };
  }
}
