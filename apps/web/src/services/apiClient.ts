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
  type OrderSummaryView,
  type RestaurantListItem,
  type Review,
  type UpdateStatusResult,
  type UserProfileView,
} from '@/lib/types';
import { apiError, type ApiRuntime } from './context';
import { MockBackend } from './mockBackend';
import { RealClient } from './realClient';

export interface CheckoutResult {
  cartId: string;
  paymentMethod: PaymentMethod;
  status: 'CHECKOUT_INITIATED';
}

/**
 * The single data entry point used by every screen. Built backend endpoints
 * always go through the real api-gateway. Reviews still use the simulated
 * session ledger because the user explicitly skipped that backend feature.
 */
export class ApiClient {
  readonly mock: MockBackend;
  private readonly real: RealClient;

  constructor(private readonly rt: ApiRuntime) {
    this.mock = new MockBackend(rt);
    this.real = new RealClient(rt);
  }

  private requireUser(): { sub: string; name: string } {
    const a = this.rt.getAuth();
    if (!a) throw apiError(401, 'Unauthorized', 'Cần đăng nhập.');
    return { sub: a.sub, name: a.name };
  }

  /* ── restaurant-service (built) ───────────────────────────────────────── */

  listRestaurants(): Promise<RestaurantListItem[]> {
    return this.real.listRestaurants();
  }
  getMenus(restaurantId: string): Promise<MenuView[]> {
    return this.real.getMenus(restaurantId);
  }
  createRestaurant(dto: CreateRestaurantDto): Promise<{ id: string }> {
    return this.real.createRestaurant(dto);
  }
  createMenu(restaurantId: string, dto: CreateMenuDto): Promise<{ id: string }> {
    return this.real.createMenu(restaurantId, dto);
  }
  createMenuItem(restaurantId: string, menuId: string, dto: CreateMenuItemDto): Promise<{ id: string }> {
    return this.real.createMenuItem(restaurantId, menuId, dto);
  }
  updateMenuItemPrice(restaurantId: string, menuId: string, itemId: string, priceMinor: number): Promise<{ id: string }> {
    return this.real.updateMenuItemPrice(restaurantId, menuId, itemId, priceMinor);
  }
  toggleAvailability(restaurantId: string, menuId: string, itemId: string, isAvailable: boolean): Promise<void> {
    return this.real.updateMenuItemAvailability(restaurantId, menuId, itemId, isAvailable);
  }

  /* ── cart-service (built) ─────────────────────────────────────────────── */

  getCart(): Promise<CartView> {
    return this.real.getCart();
  }
  addItemToCart(restaurantId: string, menuItemId: string, quantity: number): Promise<CartView> {
    return this.real.addItemToCart(restaurantId, menuItemId, quantity);
  }
  removeCartItem(menuItemId: string): Promise<CartView> {
    return this.real.removeCartItem(menuItemId);
  }
  clearCart(): Promise<CartView> {
    return this.real.clearCart();
  }
  checkout(deliveryAddress: string, paymentMethod: PaymentMethod): Promise<CheckoutResult> {
    return this.real.checkout(deliveryAddress, paymentMethod);
  }

  /* ── order-service (built) ────────────────────────────────────────────── */

  listOrders(): Promise<OrderSummaryView[]> {
    return this.real.listOrders();
  }
  getOrder(orderId: string): Promise<OrderDetailView> {
    return this.real.getOrder(orderId);
  }
  /** Customer-driven status change (e.g. cancel). Owner-scoped on the real backend. */
  updateOrderStatus(orderId: string, status: OrderStatus): Promise<UpdateStatusResult> {
    return this.real.updateOrderStatus(orderId, status);
  }

  /* ── cross-role order routes (built) ──────────────────────────────────── */

  listOrdersByRestaurant(restaurantId: string): Promise<AdminOrderView[]> {
    return this.real.listOrdersByRestaurant(restaurantId);
  }
  listDeliveries(scope: 'available' | 'mine' = 'available'): Promise<AdminOrderView[]> {
    return this.real.listDeliveries(scope);
  }
  async assignDelivery(orderId: string): Promise<void> {
    const user = this.requireUser();
    await this.real.assignDelivery(orderId, user.name);
  }
  adminUpdateOrderStatus(orderId: string, status: OrderStatus): Promise<UpdateStatusResult> {
    return this.real.updateOrderStatus(orderId, status);
  }

  /* ── user-profile-service (built) ───────────────────────────────────── */

  getMyProfile(): Promise<UserProfileView> {
    return this.real.getMyProfile();
  }

  /* ── chat-service (built) ─────────────────────────────────────────────── */

  listConversations(params?: { orderId?: string; restaurantId?: string }): Promise<ConversationView[]> {
    return this.real.listConversations(params);
  }
  listMessages(conversationId: string): Promise<ChatMessageView[]> {
    return this.real.listMessages(conversationId);
  }
  async sendMessage(conversationId: string, body: string): Promise<ChatMessageView> {
    const user = this.requireUser();
    return this.real.sendMessage(conversationId, body, user.name);
  }

  /* ── reviews (skipped backend feature) ───────────────────────────────── */

  listReviews(restaurantId: string): Promise<Review[]> {
    return this.mock.listReviews(restaurantId);
  }
  async addReview(input: Omit<Review, 'id' | 'createdAt'>): Promise<Review> {
    return this.mock.addReview(input);
  }
}
