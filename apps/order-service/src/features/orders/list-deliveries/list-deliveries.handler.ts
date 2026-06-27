import { OrderStatus as PrismaOrderStatus, Prisma } from '@prisma/client';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { ORDER_BOARD_LIMIT } from '../order-board.constants';
import {
  type AdminOrderView,
  orderBoardSelect,
  toAdminOrderView,
} from '../order-board.view';
import { ListDeliveriesQuery } from './list-deliveries.query';

@QueryHandler(ListDeliveriesQuery)
export class ListDeliveriesHandler
  implements IQueryHandler<ListDeliveriesQuery, AdminOrderView[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: ListDeliveriesQuery): Promise<AdminOrderView[]> {
    // Scope the query server-side so the board is always bounded. Previously this
    // returned EVERY COOKING/DELIVERING order in the system (unfiltered, no take),
    // which made the shipper board fetch tens of thousands of rows.
    const where: Prisma.OrderWhereInput =
      query.scope === 'mine'
        ? {
            assignedShipperId: query.shipperId,
            status: {
              in: [PrismaOrderStatus.COOKING, PrismaOrderStatus.DELIVERING],
            },
          }
        : { status: PrismaOrderStatus.COOKING, assignedShipperId: null };

    const rows = await this.prisma.order.findMany({
      where,
      select: orderBoardSelect,
      orderBy: { createdAt: 'desc' },
      take: ORDER_BOARD_LIMIT,
    });
    return rows.map(toAdminOrderView);
  }
}
