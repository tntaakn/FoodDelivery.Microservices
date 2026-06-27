/**
 * Type surface for the demo UI.
 *
 * The READ/WRITE contract types below mirror the real backend EXACTLY (see each
 * service's handlers/DTOs). Reviews are still a frontend-only concept because
 * the backend route was intentionally skipped.
 */

/* ───────────────────────── Order lifecycle (shared-types) ───────────────── */

export const OrderStatus = {
  PENDING: 'PENDING',
  CONFIRMING: 'CONFIRMING',
  COOKING: 'COOKING',
  DELIVERING: 'DELIVERING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentMethod = {
  COD: 'COD',
  VNPAY: 'VNPAY',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const ChatConversationKind = {
  SHIPPER_CUSTOMER: 'SHIPPER_CUSTOMER',
  SHIPPER_RESTAURANT: 'SHIPPER_RESTAURANT',
} as const;
export type ChatConversationKind =
  (typeof ChatConversationKind)[keyof typeof ChatConversationKind];

export const ChatParticipantRole = {
  CUSTOMER: 'CUSTOMER',
  RESTAURANT: 'RESTAURANT',
  SHIPPER: 'SHIPPER',
} as const;
export type ChatParticipantRole =
  (typeof ChatParticipantRole)[keyof typeof ChatParticipantRole];

export const ChatConversationStatus = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;
export type ChatConversationStatus =
  (typeof ChatConversationStatus)[keyof typeof ChatConversationStatus];

/* ───────────────────────── restaurant-service ──────────────────────────── */

/** GET /api/v1/restaurants */
export interface RestaurantListItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

/** GET /api/v1/restaurants/:rid/menus → MenuView[] */
export interface MenuView {
  id: string;
  name: string;
  items: MenuItemView[];
}

export interface MenuItemView {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  isAvailable: boolean;
}

export interface CreateRestaurantDto {
  name: string;
  address?: string;
  phone?: string;
}
export interface CreateMenuDto {
  name: string;
}
export interface CreateMenuItemDto {
  name: string;
  description?: string;
  priceMinor: number;
  isAvailable?: boolean;
}

/* ───────────────────────── cart-service ────────────────────────────────── */

/** A line shared between cart checkout and order creation (shared-types). */
export interface LineItem {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
}

export interface CartItemView {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

/** GET /api/v1/cart (and returned by the mutating cart commands). */
export interface CartView {
  restaurantId: string | null;
  items: CartItemView[];
  totalMinor: number;
}

export interface AddItemToCartDto {
  restaurantId: string;
  menuItemId: string;
  quantity: number;
}
export interface CheckoutCartDto {
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
}

/* ───────────────────────── order-service ───────────────────────────────── */

/** GET /api/v1/orders (caller-scoped). */
export interface OrderSummaryView {
  id: string;
  cartId: string;
  restaurantId: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  totalMinor: number;
  deliveryAddress: string;
  itemCount: number;
  createdAt: string;
}

export interface OrderItemView {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
}

/** GET /api/v1/orders/:id (owner-scoped). */
export interface OrderDetailView {
  id: string;
  cartId: string;
  restaurantId: string;
  assignedShipperId: string | null;
  assignedShipperName: string | null;
  restaurantHandoffConfirmedAt: string | null;
  shipperPickupConfirmedAt: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  totalMinor: number;
  deliveryAddress: string;
  items: OrderItemView[];
  createdAt: string;
  updatedAt: string;
}

export interface UpdateStatusDto {
  status: OrderStatus;
}

export interface UpdateStatusResult {
  id: string;
  status: OrderStatus;
}

/* ───────────────────────── Frontend-only extended types ────────────────── */

export type Role = 'admin' | 'customer' | 'restaurant' | 'shipper';
export type AppFlavor = 'system' | 'customer' | 'restaurant' | 'shipper';

/** The signed-in identity. `sub` becomes the trusted `x-user-id` downstream. */
export interface AuthUser {
  sub: string;
  name: string;
  email?: string;
  roles: Role[];
  accessToken?: string;
  refreshToken?: string;
  /** Kept so logout/login can pass it as `id_token_hint` for a silent Keycloak logout. */
  idToken?: string;
  accessTokenExpiresAt?: number;
  /**
   * The restaurant this operator owns, from the Keycloak `restaurant_id` claim.
   * Present only for `restaurant`-role accounts; it binds the restaurant console
   * to a single restaurant (the operator never picks another restaurant).
   */
  restaurantId?: string;
}

export interface UserOrderStatsView {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalSpentMinor: number;
  averageCompletedOrderMinor: number;
  lastOrderAt: string | null;
  lastCompletedAt: string | null;
  favoriteRestaurantId: string | null;
  favoriteRestaurantOrderCount: number;
}

export interface UserProfileView {
  userId: string;
  email: string | null;
  displayName: string | null;
  phone: string | null;
  defaultAddress: string | null;
  roles: string[];
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: UserOrderStatsView;
}

/** A cross-role order view used by restaurant and shipper boards. */
export interface AdminOrderView extends OrderDetailView {
  customerId: string;
  customerName: string;
  restaurantName: string;
}

/* ───────────────────────── chat-service ───────────────────────────────── */

export interface ChatMessageView {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: ChatParticipantRole;
  senderName: string | null;
  body: string;
  createdAt: string;
}

export interface ConversationView {
  id: string;
  orderId: string;
  kind: ChatConversationKind;
  status: ChatConversationStatus;
  customerId: string | null;
  restaurantId: string | null;
  shipperId: string | null;
  closedAt: string | null;
  messageCount: number;
  lastMessage: ChatMessageView | null;
  createdAt: string;
  updatedAt: string;
}

/** A restaurant review (demo-only extension). */
export interface Review {
  id: string;
  restaurantId: string;
  customerId: string;
  customerName: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
}

/** Error surfaced by the API layer (real HTTP error or simulated fault). */
export interface ApiError {
  status: number;
  error: string;
  message: string;
}
