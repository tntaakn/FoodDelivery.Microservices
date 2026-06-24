import { OrderStatus as PrismaOrderStatus } from '@prisma/client';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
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

  async execute(): Promise<AdminOrderView[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        status: { in: [PrismaOrderStatus.COOKING, PrismaOrderStatus.DELIVERING] },
      },
      select: orderBoardSelect,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toAdminOrderView);
  }
}
