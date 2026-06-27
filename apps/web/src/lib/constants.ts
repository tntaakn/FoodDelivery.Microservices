import { OrderStatus, type AppFlavor, type Role } from './types';

/* ───────────────────────── Tones (badge color keys) ────────────────────── */

export type Tone =
  | 'brand'
  | 'amber'
  | 'orange'
  | 'sky'
  | 'emerald'
  | 'rose'
  | 'violet'
  | 'slate';

/* ───────────────────────── Order status metadata ───────────────────────── */

export interface StatusMeta {
  label: string;
  tone: Tone;
  /** 0..4 progress step for the stepper (CANCELLED = -1, off the happy path). */
  step: number;
  description: string;
}

export const STATUS_META: Record<OrderStatus, StatusMeta> = {
  PENDING: {
    label: 'Chờ thanh toán',
    tone: 'slate',
    step: 0,
    description: 'Đơn VNPay vừa tạo, đang chờ thanh toán.',
  },
  CONFIRMING: {
    label: 'Chờ nhà hàng xác nhận',
    tone: 'amber',
    step: 1,
    description: 'Đơn đã đặt/thanh toán, đang chờ nhà hàng xác nhận.',
  },
  COOKING: {
    label: 'Đang chuẩn bị',
    tone: 'orange',
    step: 2,
    description: 'Nhà hàng đã nhận và đang chuẩn bị món.',
  },
  DELIVERING: {
    label: 'Đang giao',
    tone: 'sky',
    step: 3,
    description: 'Tài xế đã lấy hàng và đang trên đường giao.',
  },
  COMPLETED: {
    label: 'Hoàn tất',
    tone: 'emerald',
    step: 4,
    description: 'Đơn đã giao thành công.',
  },
  CANCELLED: {
    label: 'Đã hủy',
    tone: 'rose',
    step: -1,
    description: 'Đơn đã bị hủy.',
  },
};

/** The happy-path order of statuses, for steppers/progress. */
export const STATUS_FLOW: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMING,
  OrderStatus.COOKING,
  OrderStatus.DELIVERING,
  OrderStatus.COMPLETED,
];

/**
 * The backend state machine (order-service `Order.changeStatus`):
 * PENDING → CONFIRMING → COOKING → DELIVERING → COMPLETED; CANCELLED from any
 * non-terminal. CONFIRMING means "chờ nhà hàng xác nhận" — the restaurant must
 * accept the order before it starts being prepared; COOKING means "đang chuẩn
 * bị"; DELIVERING is reached only after both restaurant handoff and shipper
 * pickup confirmations are recorded.
 */
export const ALL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.CONFIRMING, OrderStatus.CANCELLED],
  CONFIRMING: [OrderStatus.COOKING, OrderStatus.CANCELLED],
  COOKING: [OrderStatus.DELIVERING, OrderStatus.CANCELLED],
  DELIVERING: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Frontend-only role authorization for driving the state machine (the real backend
 * does NOT role-gate update-status yet — see CONTEXT.md follow-ups). This models
 * the intended hand-off: customer orders → restaurant confirms the order
 * (CONFIRMING → COOKING) → restaurant and shipper both confirm pickup
 * (DELIVERING) → shipper delivers (COMPLETED).
 */
export const ROLE_TRANSITIONS: Record<Role, Partial<Record<OrderStatus, OrderStatus[]>>> = {
  admin: {},
  customer: {
    PENDING: [OrderStatus.CANCELLED],
    CONFIRMING: [OrderStatus.CANCELLED],
    COOKING: [OrderStatus.CANCELLED],
  },
  restaurant: {
    CONFIRMING: [OrderStatus.COOKING, OrderStatus.CANCELLED],
    COOKING: [OrderStatus.DELIVERING, OrderStatus.CANCELLED],
  },
  shipper: {
    COOKING: [OrderStatus.DELIVERING],
    DELIVERING: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  },
};

/** Allowed next statuses for a given (role, current status). */
export function allowedTransitions(role: Role, from: OrderStatus): OrderStatus[] {
  return ROLE_TRANSITIONS[role][from] ?? [];
}

/** Human label for the action that performs a transition. */
export const TRANSITION_LABEL: Partial<Record<OrderStatus, string>> = {
  COOKING: 'Xác nhận đơn',
  DELIVERING: 'Đã nhận hàng',
  COMPLETED: 'Đã giao xong',
  CANCELLED: 'Hủy đơn',
};

/* ───────────────────────── Role metadata ───────────────────────────────── */

export interface RoleMeta {
  label: string;
  short: string;
  tone: Tone;
  /** lucide-react icon name. */
  icon: string;
  description: string;
  home: string;
}

export const ROLE_META: Record<Role, RoleMeta> = {
  admin: {
    label: 'Quản trị',
    short: 'Admin',
    tone: 'violet',
    icon: 'ShieldCheck',
    description: 'Theo dõi hệ thống, người dùng, nhà hàng, và tài xế.',
    home: '/system',
  },
  customer: {
    label: 'Khách hàng',
    short: 'Khách',
    tone: 'brand',
    icon: 'ShoppingBag',
    description: 'Duyệt nhà hàng, đặt món, theo dõi đơn.',
    home: '/customer',
  },
  restaurant: {
    label: 'Nhà hàng',
    short: 'Nhà hàng',
    tone: 'emerald',
    icon: 'ChefHat',
    description: 'Quản lý thực đơn, giá, và xử lý đơn đến.',
    home: '/restaurant',
  },
  shipper: {
    label: 'Tài xế',
    short: 'Tài xế',
    tone: 'sky',
    icon: 'Bike',
    description: 'Nhận đơn, giao hàng, cập nhật trạng thái.',
    home: '/shipper',
  },
};

export const ROLES: Role[] = ['admin', 'customer', 'restaurant', 'shipper'];

export interface AppMeta {
  label: string;
  role: Role;
  home: string;
  port: number;
}

export const APP_META: Record<AppFlavor, AppMeta> = {
  system: { label: 'System Tracking', role: 'admin', home: '/system', port: 3000 },
  customer: { label: 'Customer App', role: 'customer', home: '/customer', port: 3001 },
  restaurant: { label: 'Restaurant App', role: 'restaurant', home: '/restaurant', port: 3002 },
  shipper: { label: 'Shipper App', role: 'shipper', home: '/shipper', port: 3003 },
};

function parseAppFlavor(value: string | undefined): AppFlavor {
  if (value === 'customer' || value === 'restaurant' || value === 'shipper') return value;
  return 'system';
}

export const APP_FLAVOR: AppFlavor = parseAppFlavor(import.meta.env.VITE_APP_KIND);

/* ───────────────────────── Service topology ────────────────────────────── */

export type ServiceKind = 'edge' | 'service' | 'identity' | 'broker' | 'cache' | 'db';

export interface ServiceNode {
  id: string;
  label: string;
  kind: ServiceKind;
  port?: string;
  /** Lane for layout: 0 = client, 1 = edge, 2 = services, 3 = infra. */
  lane: number;
  tone: Tone;
  note: string;
}

export const SERVICE_NODES: ServiceNode[] = [
  { id: 'web', label: 'system-tracking', kind: 'edge', port: '3000', lane: 0, tone: 'violet', note: 'Admin + System dashboards.' },
  { id: 'customer-web', label: 'customer-app', kind: 'edge', port: '3001', lane: 0, tone: 'brand', note: 'Khách hàng đặt món.' },
  { id: 'restaurant-web', label: 'restaurant-app', kind: 'edge', port: '3002', lane: 0, tone: 'emerald', note: 'Nhà hàng quản lý menu và đơn.' },
  { id: 'shipper-web', label: 'shipper-app', kind: 'edge', port: '3003', lane: 0, tone: 'sky', note: 'Tài xế nhận và giao đơn.' },
  { id: 'gateway', label: 'api-gateway', kind: 'edge', port: '5000', lane: 1, tone: 'violet', note: 'Trạm gác: CORS + verify token + proxy.' },
  { id: 'keycloak', label: 'keycloak', kind: 'identity', port: '8080', lane: 1, tone: 'slate', note: 'OIDC realm food-delivery + JWKS.' },
  { id: 'restaurant', label: 'restaurant-service', kind: 'service', port: '5001', lane: 2, tone: 'emerald', note: 'Nhà hàng / Menu / Món (Postgres).' },
  { id: 'cart', label: 'cart-service', kind: 'service', port: '5002', lane: 2, tone: 'brand', note: 'Giỏ hàng (Redis) + phát cart.checkout.' },
  { id: 'order', label: 'order-service', kind: 'service', port: '5003', lane: 2, tone: 'amber', note: 'Đơn hàng (Postgres) + hứng cart.checkout.' },
  { id: 'payment', label: 'payment-service', kind: 'service', port: '5004', lane: 2, tone: 'sky', note: 'VNPay URL/IPN + phát payment.completed.' },
  { id: 'chat', label: 'chat-service', kind: 'service', port: '5005', lane: 2, tone: 'violet', note: 'Hội thoại theo đơn hàng (Postgres).' },
  { id: 'user-profile', label: 'user-profile-service', kind: 'service', port: '5006', lane: 2, tone: 'slate', note: 'Hồ sơ người dùng và snapshot lịch sử đơn.' },
  { id: 'rabbitmq', label: 'RabbitMQ', kind: 'broker', port: '5673', lane: 3, tone: 'orange', note: 'Message broker (checkout/payment queues).' },
  { id: 'redis', label: 'Redis', kind: 'cache', port: '6380', lane: 3, tone: 'rose', note: 'Cache giỏ hàng (TTL 24h).' },
  { id: 'restaurant-db', label: 'restaurant-db', kind: 'db', port: '5431', lane: 3, tone: 'emerald', note: 'Postgres của restaurant-service.' },
  { id: 'order-db', label: 'order-db', kind: 'db', port: '5532', lane: 3, tone: 'amber', note: 'Postgres của order-service.' },
  { id: 'chat-db', label: 'chat-db', kind: 'db', port: '5632', lane: 3, tone: 'violet', note: 'Postgres của chat-service.' },
  { id: 'user-profile-db', label: 'user-profile-db', kind: 'db', port: '5732', lane: 3, tone: 'slate', note: 'Postgres của user-profile-service.' },
];

/** Routing keys / queues on the broker (mirror @food-delivery/shared-events). */
export const EVENT_PATTERNS = {
  CART_CHECKOUT: 'cart.checkout',
  PAYMENT_COMPLETED: 'payment.completed',
  DELIVERY_ASSIGNED: 'delivery.assigned',
  ORDER_CLOSED: 'order.closed',
  ORDER_CREATED: 'order.created',
  ORDER_STATUS_CHANGED: 'order.status.changed',
  MENU_ITEM_UPDATED: 'menu.item.updated',
} as const;

export const CART_CHECKOUT_QUEUE = 'cart_checkout_queue';
export const PAYMENT_COMPLETED_QUEUE = 'payment_completed_queue';
export const CHAT_LIFECYCLE_QUEUE = 'chat_lifecycle_queue';
export const USER_PROFILE_QUEUE = 'user_profile_queue';

/* ───────────────────────── Config defaults ─────────────────────────────── */

export const DEFAULT_GATEWAY_URL = 'http://localhost:5000';
export const DEFAULT_KEYCLOAK_URL = 'http://localhost:8080';
export const DEFAULT_KEYCLOAK_REALM = 'food-delivery';
export const DEFAULT_KEYCLOAK_CLIENT_ID = 'food-delivery-web';

export const KEYCLOAK_URL =
  import.meta.env.VITE_KEYCLOAK_URL ?? DEFAULT_KEYCLOAK_URL;
export const KEYCLOAK_REALM =
  import.meta.env.VITE_KEYCLOAK_REALM ?? DEFAULT_KEYCLOAK_REALM;
export const KEYCLOAK_CLIENT_ID =
  import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? DEFAULT_KEYCLOAK_CLIENT_ID;

export const LS_KEYS = {
  settings: 'foodflow.settings.v1',
  session: 'foodflow.session.v1',
} as const;
