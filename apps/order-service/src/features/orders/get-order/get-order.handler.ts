import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import { NotFoundException } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { GetOrderQuery } from './get-order.query';

export interface OrderItemView {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
}

/** Read model: a full order with its lines. */
export interface OrderDetailView {
  id: string;
  cartId: string;
  restaurantId: string;
  assignedShipperId: string | null;
  assignedShipperName: string | null;
  restaurantHandoffConfirmedAt: Date | null;
  shipperPickupConfirmedAt: Date | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  totalMinor: number;
  deliveryAddress: string;
  items: OrderItemView[];
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Read path: Prisma direct, scoped to the caller's own order. A non-existent id
 * AND an id owned by someone else both return 404 — we never disclose that an
 * order exists for a different customer.
 */
@QueryHandler(GetOrderQuery)
export class GetOrderHandler implements IQueryHandler<GetOrderQuery, OrderDetailView> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetOrderQuery): Promise<OrderDetailView> {
    const row = await this.prisma.order.findFirst({
      where: { id: query.orderId, customerId: query.customerId },
      select: {
        id: true,
        cartId: true,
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
          select: { menuItemId: true, name: true, unitMinor: true, quantity: true },
        },
      },
    });

    if (row === null) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${query.orderId}'.`);
    }

    return {
      ...row,
      status: OrderStatus[row.status],
      paymentMethod: PaymentMethod[row.paymentMethod],
    };
  }
}
