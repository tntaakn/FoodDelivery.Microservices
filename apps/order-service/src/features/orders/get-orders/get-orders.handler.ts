import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { ORDER_BOARD_LIMIT } from '../order-board.constants';
import { GetOrdersQuery } from './get-orders.query';

/** Read model: an order summary for the customer's order list. */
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
  createdAt: Date;
}

/**
 * Read path (Bước 3.5 pattern): NO domain, NO repository, NO mapper. Inject
 * Prisma, `select` exactly the columns the list needs, scope strictly to the
 * caller's own orders (customerId from the trusted x-user-id header).
 */
@QueryHandler(GetOrdersQuery)
export class GetOrdersHandler implements IQueryHandler<GetOrdersQuery, OrderSummaryView[]> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetOrdersQuery): Promise<OrderSummaryView[]> {
    const rows = await this.prisma.order.findMany({
      where: { customerId: query.customerId },
      select: {
        id: true,
        cartId: true,
        restaurantId: true,
        status: true,
        paymentMethod: true,
        paymentUrl: true,
        totalMinor: true,
        deliveryAddress: true,
        createdAt: true,
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: ORDER_BOARD_LIMIT,
    });

    return rows.map((row) => ({
      id: row.id,
      cartId: row.cartId,
      restaurantId: row.restaurantId,
      status: OrderStatus[row.status],
      paymentMethod: PaymentMethod[row.paymentMethod],
      paymentUrl: row.paymentUrl,
      totalMinor: row.totalMinor,
      deliveryAddress: row.deliveryAddress,
      itemCount: row._count.items,
      createdAt: row.createdAt,
    }));
  }
}
