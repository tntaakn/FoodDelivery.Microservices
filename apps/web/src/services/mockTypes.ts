import type { OrderItemView, OrderStatus, PaymentMethod, Review } from '@/lib/types';

/** In-memory entity shapes for frontend-only extended flows. */

export interface MockMenuItem {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  isAvailable: boolean;
}

export interface MockMenu {
  id: string;
  restaurantId: string;
  name: string;
  items: MockMenuItem[];
}

export interface MockRestaurant {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  ownerId: string | null;
}

export interface MockCartItem {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
}

export interface MockCart {
  restaurantId: string | null;
  items: MockCartItem[];
}

export interface MockOrder {
  id: string;
  cartId: string;
  restaurantId: string;
  restaurantName: string;
  customerId: string;
  customerName: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  totalMinor: number;
  deliveryAddress: string;
  items: OrderItemView[];
  assignedShipperId: string | null;
  assignedShipperName: string | null;
  restaurantHandoffConfirmedAt: string | null;
  shipperPickupConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MockState {
  restaurants: MockRestaurant[];
  menus: MockMenu[];
  carts: Record<string, MockCart>;
  orders: MockOrder[];
  reviews: Review[];
  processedEventIds: Set<string>;
}
