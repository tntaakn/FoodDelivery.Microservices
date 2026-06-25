import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import { Prisma } from '@prisma/client';

export const orderBoardSelect = {
  id: true,
  cartId: true,
  customerId: true,
  restaurantId: true,
  assignedShipperId: true,
  assignedShipperName: true,
  restaurantHandoffConfirmedAt: true,
  shipperPickupConfirmedAt: true,
  status: true,
  paymentMethod: true,
  paymentUrl: true,
  totalMinor: true,
  deliveryAddress: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: {
      menuItemId: true,
      name: true,
      unitMinor: true,
      quantity: true,
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.OrderSelect;

type OrderBoardRow = Prisma.OrderGetPayload<{ select: typeof orderBoardSelect }>;

export interface AdminOrderView {
  id: string;
  cartId: string;
  customerId: string;
  customerName: string;
  restaurantId: string;
  restaurantName: string;
  assignedShipperId: string | null;
  assignedShipperName: string | null;
  restaurantHandoffConfirmedAt: Date | null;
  shipperPickupConfirmedAt: Date | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  totalMinor: number;
  deliveryAddress: string;
  items: Array<{
    menuItemId: string;
    name: string;
    unitMinor: number;
    quantity: number;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export function toAdminOrderView(row: OrderBoardRow): AdminOrderView {
  return {
    id: row.id,
    cartId: row.cartId,
    customerId: row.customerId,
    customerName: labelFromId('Khach', row.customerId),
    restaurantId: row.restaurantId,
    restaurantName: labelFromId('Nha hang', row.restaurantId),
    assignedShipperId: row.assignedShipperId,
    assignedShipperName: row.assignedShipperName,
    restaurantHandoffConfirmedAt: row.restaurantHandoffConfirmedAt,
    shipperPickupConfirmedAt: row.shipperPickupConfirmedAt,
    status: OrderStatus[row.status],
    paymentMethod: PaymentMethod[row.paymentMethod],
    paymentUrl: row.paymentUrl,
    totalMinor: row.totalMinor,
    deliveryAddress: row.deliveryAddress,
    items: row.items,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function labelFromId(prefix: string, id: string): string {
  return `${prefix} ${id.slice(0, 8)}`;
}
