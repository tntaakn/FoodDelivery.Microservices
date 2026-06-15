import {
  type AdminOrderView,
  type CartView,
  type CreateMenuDto,
  type CreateMenuItemDto,
  type CreateRestaurantDto,
  type MenuView,
  type OrderDetailView,
  type OrderStatus,
  type OrderSummaryView,
  type RestaurantListItem,
  type Review,
} from '@/lib/types';
import { apiError, type ApiRuntime } from './context';
import { MockBackend } from './mockBackend';
import { RealClient } from './realClient';

export interface CheckoutResult {
  accepted: true;
  /** Present in Demo mode; undefined in Live mode (the real service returns 202). */
  orderId?: string;
}

/**
 * The single data entry point used by every screen. Per method it routes to the
 * real api-gateway (Live mode) or the in-browser simulation (Demo mode). The
 * "extended" methods (shipper/restaurant boards, reviews, availability toggle)
 * have NO real endpoint, so they ALWAYS use the simulated session ledger — this
 * is exactly the hybrid the user picked.
 */
export class ApiClient {
  readonly mock: MockBackend;
  private readonly real: RealClient;

  constructor(private readonly rt: ApiRuntime) {
    this.mock = new MockBackend(rt);
    this.real = new RealClient(rt);
  }

  private get live(): boolean {
    return this.rt.getMode() === 'live';
  }

  private requireUser(): { sub: string; name: string } {
    const a = this.rt.getAuth();
    if (!a) throw apiError(401, 'Unauthorized', 'Cần đăng nhập.');
    return { sub: a.sub, name: a.name };
  }

  /* ── restaurant-service (built) ───────────────────────────────────────── */

  listRestaurants(): Promise<RestaurantListItem[]> {
    return this.live ? this.real.listRestaurants() : this.mock.listRestaurants();
  }
  getMenus(restaurantId: string): Promise<MenuView[]> {
    return this.live ? this.real.getMenus(restaurantId) : this.mock.getMenus(restaurantId);
  }
  createRestaurant(dto: CreateRestaurantDto): Promise<{ id: string }> {
    return this.live ? this.real.createRestaurant(dto) : this.mock.createRestaurant(dto);
  }
  createMenu(restaurantId: string, dto: CreateMenuDto): Promise<{ id: string }> {
    return this.live ? this.real.createMenu(restaurantId, dto) : this.mock.createMenu(restaurantId, dto);
  }
  createMenuItem(restaurantId: string, menuId: string, dto: CreateMenuItemDto): Promise<{ id: string }> {
    return this.live
      ? this.real.createMenuItem(restaurantId, menuId, dto)
      : this.mock.createMenuItem(restaurantId, menuId, dto);
  }
  updateMenuItemPrice(restaurantId: string, menuId: string, itemId: string, priceMinor: number): Promise<{ id: string }> {
    return this.live
      ? this.real.updateMenuItemPrice(restaurantId, menuId, itemId, priceMinor)
      : this.mock.updateMenuItemPrice(restaurantId, menuId, itemId, priceMinor);
  }

  /* ── cart-service (built) ─────────────────────────────────────────────── */

  getCart(): Promise<CartView> {
    return this.live ? this.real.getCart() : this.mock.getCart(this.requireUser().sub);
  }
  addItemToCart(restaurantId: string, menuItemId: string, quantity: number): Promise<CartView> {
    return this.live
      ? this.real.addItemToCart(restaurantId, menuItemId, quantity)
      : this.mock.addItemToCart(this.requireUser().sub, restaurantId, menuItemId, quantity);
  }
  removeCartItem(menuItemId: string): Promise<CartView> {
    return this.live ? this.real.removeCartItem(menuItemId) : this.mock.removeCartItem(this.requireUser().sub, menuItemId);
  }
  clearCart(): Promise<CartView> {
    return this.live ? this.real.clearCart() : this.mock.clearCart(this.requireUser().sub);
  }
  async checkout(deliveryAddress: string): Promise<CheckoutResult> {
    if (this.live) {
      await this.real.checkout(deliveryAddress);
      return { accepted: true };
    }
    const user = this.requireUser();
    const res = await this.mock.checkout(user.sub, user.name, deliveryAddress);
    return { accepted: true, orderId: res.orderId };
  }

  /* ── order-service (built) ────────────────────────────────────────────── */

  listOrders(): Promise<OrderSummaryView[]> {
    return this.live ? this.real.listOrders() : this.mock.listOrders(this.requireUser().sub);
  }
  getOrder(orderId: string): Promise<OrderDetailView> {
    return this.live ? this.real.getOrder(orderId) : this.mock.getOrder(this.requireUser().sub, orderId);
  }
  /** Customer-driven status change (e.g. cancel). Owner-scoped on the real backend. */
  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    if (this.live) {
      await this.real.updateOrderStatus(orderId, status);
    } else {
      await this.mock.updateOrderStatus(orderId, status);
    }
  }

  /* ── extended (always simulated — no real endpoint) ───────────────────── */

  listOrdersByRestaurant(restaurantId: string): Promise<AdminOrderView[]> {
    return this.mock.listOrdersByRestaurant(restaurantId);
  }
  listDeliveries(): Promise<AdminOrderView[]> {
    return this.mock.listDeliveries();
  }
  async assignDelivery(orderId: string): Promise<void> {
    const user = this.requireUser();
    await this.mock.assignDelivery(orderId, user.sub, user.name);
  }
  /** Restaurant/shipper board status changes operate on the simulated ledger. */
  async adminUpdateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    await this.mock.updateOrderStatus(orderId, status);
  }
  toggleAvailability(restaurantId: string, menuId: string, itemId: string, isAvailable: boolean): Promise<void> {
    return this.mock.toggleAvailability(restaurantId, menuId, itemId, isAvailable);
  }
  listReviews(restaurantId: string): Promise<Review[]> {
    return this.mock.listReviews(restaurantId);
  }
  async addReview(input: Omit<Review, 'id' | 'createdAt'>): Promise<Review> {
    return this.mock.addReview(input);
  }

  resetDemoData(): void {
    this.mock.reset();
  }
}
