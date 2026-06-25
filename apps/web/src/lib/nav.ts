import {
  Bike,
  ClipboardList,
  Compass,
  Gauge,
  ListOrdered,
  MessageCircle,
  type LucideIcon,
  Network,
  PackageCheck,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  UtensilsCrossed,
} from 'lucide-react';
import type { Role } from './types';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Exact match (for index routes). */
  end?: boolean;
}

/**
 * Canonical route paths per role. This is the integration contract: feature
 * screens live at exactly these paths and the sidebar links here.
 */
export const NAV: Record<Role, NavItem[]> = {
  admin: [
    { label: 'System Dashboard', to: '/system', icon: Gauge, end: true },
    { label: 'Admin Dashboard', to: '/admin', icon: ShieldCheck },
  ],
  customer: [
    { label: 'Khám phá', to: '/customer', icon: Compass, end: true },
    { label: 'Giỏ hàng', to: '/customer/cart', icon: ShoppingCart },
    { label: 'Đơn của tôi', to: '/customer/orders', icon: Receipt },
    { label: 'Tin nhắn', to: '/customer/messages', icon: MessageCircle },
  ],
  restaurant: [
    { label: 'Tổng quan', to: '/restaurant', icon: ClipboardList, end: true },
    { label: 'Thực đơn', to: '/restaurant/menu', icon: UtensilsCrossed },
    { label: 'Đơn đến', to: '/restaurant/orders', icon: ListOrdered },
    { label: 'Tin nhắn', to: '/restaurant/messages', icon: MessageCircle },
  ],
  shipper: [
    { label: 'Đơn khả dụng', to: '/shipper', icon: PackageCheck, end: true },
    { label: 'Đang giao', to: '/shipper/active', icon: Bike },
    { label: 'Tin nhắn', to: '/shipper/messages', icon: MessageCircle },
  ],
};

/** Shared link available to every role. */
export const SYSTEM_NAV: NavItem = { label: 'Hệ thống', to: '/system', icon: Network };
