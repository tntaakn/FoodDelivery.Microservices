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
    label: 'Chờ xác nhận',
    tone: 'amber',
    step: 0,
    description: 'Đơn vừa tạo, chờ nhà hàng xác nhận.',
  },
  COOKING: {
    label: 'Đang nấu',
    tone: 'orange',
    step: 1,
    description: 'Nhà hàng đã nhận và đang chuẩn bị món.',
  },
  DELIVERING: {
    label: 'Đang giao',
    tone: 'sky',
    step: 2,
    description: 'Tài xế đã lấy hàng và đang trên đường giao.',
  },
  COMPLETED: {
    label: 'Hoàn tất',
    tone: 'emerald',
    step: 3,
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
  OrderStatus.COOKING,
  OrderStatus.DELIVERING,
  OrderStatus.COMPLETED,
];

/**
 * The backend state machine (order-service `Order.changeStatus`):
 * PENDING → COOKING → DELIVERING → COMPLETED; CANCELLED from any non-terminal;
 * COMPLETED/CANCELLED are terminal.
 */
export const ALL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.COOKING, OrderStatus.CANCELLED],
  COOKING: [OrderStatus.DELIVERING, OrderStatus.CANCELLED],
  DELIVERING: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Frontend-only role authorization for driving the state machine (the real backend
 * does NOT role-gate update-status yet — see CONTEXT.md follow-ups). This models
 * the intended hand-off: customer orders → restaurant confirms (COOKING) →
 * shipper picks up (DELIVERING) → shipper delivers (COMPLETED).
 */
export const ROLE_TRANSITIONS: Record<Role, Partial<Record<OrderStatus, OrderStatus[]>>> = {
  admin: {},
  customer: {
    PENDING: [OrderStatus.CANCELLED],
    COOKING: [OrderStatus.CANCELLED],
  },
  restaurant: {
    PENDING: [OrderStatus.COOKING, OrderStatus.CANCELLED],
    COOKING: [OrderStatus.CANCELLED],
  },
  shipper: {
    COOKING: [OrderStatus.DELIVERING],
    DELIVERING: [OrderStatus.COMPLETED],
  },
};

/** Allowed next statuses for a given (role, current status). */
export function allowedTransitions(role: Role, from: OrderStatus): OrderStatus[] {
  return ROLE_TRANSITIONS[role][from] ?? [];
}

/** Human label for the action that performs a transition. */
export const TRANSITION_LABEL: Partial<Record<OrderStatus, string>> = {
  COOKING: 'Xác nhận & nấu',
  DELIVERING: 'Nhận đơn & lấy hàng',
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

export type ServiceKind = 'edge' | 'service' | 'broker' | 'cache' | 'db';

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
  { id: 'gateway', label: 'api-gateway', kind: 'edge', port: '5000', lane: 1, tone: 'violet', note: 'Trạm gác: CORS + verify JWT + proxy.' },
  { id: 'restaurant', label: 'restaurant-service', kind: 'service', port: '5001', lane: 2, tone: 'emerald', note: 'Nhà hàng / Menu / Món (Postgres).' },
  { id: 'cart', label: 'cart-service', kind: 'service', port: '5002', lane: 2, tone: 'brand', note: 'Giỏ hàng (Redis) + phát cart.checkout.' },
  { id: 'order', label: 'order-service', kind: 'service', port: '5003', lane: 2, tone: 'amber', note: 'Đơn hàng (Postgres) + hứng cart.checkout.' },
  { id: 'payment', label: 'payment-service', kind: 'service', port: '5004', lane: 2, tone: 'sky', note: 'VNPay URL/IPN + phát payment.completed.' },
  { id: 'rabbitmq', label: 'RabbitMQ', kind: 'broker', port: '5673', lane: 3, tone: 'orange', note: 'Message broker (checkout/payment queues).' },
  { id: 'redis', label: 'Redis', kind: 'cache', port: '6380', lane: 3, tone: 'rose', note: 'Cache giỏ hàng (TTL 24h).' },
  { id: 'restaurant-db', label: 'restaurant-db', kind: 'db', port: '5431', lane: 3, tone: 'emerald', note: 'Postgres của restaurant-service.' },
  { id: 'order-db', label: 'order-db', kind: 'db', port: '5532', lane: 3, tone: 'amber', note: 'Postgres của order-service.' },
];

/** Routing keys / queues on the broker (mirror @food-delivery/shared-events). */
export const EVENT_PATTERNS = {
  CART_CHECKOUT: 'cart.checkout',
  PAYMENT_COMPLETED: 'payment.completed',
  ORDER_CREATED: 'order.created',
  MENU_ITEM_UPDATED: 'menu.item.updated',
} as const;

export const CART_CHECKOUT_QUEUE = 'cart_checkout_queue';
export const PAYMENT_COMPLETED_QUEUE = 'payment_completed_queue';

/* ───────────────────────── Config defaults ─────────────────────────────── */

export const DEFAULT_GATEWAY_URL = 'http://localhost:5000';
/** Dev-only local compose secret; user can override in Settings for other environments. */
export const DEFAULT_JWT_SECRET = 'dev-only-secret-change-me-2026';

export const LS_KEYS = {
  settings: 'foodflow.settings.v1',
  session: 'foodflow.session.v1',
} as const;
