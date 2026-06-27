import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { ORDER_BOARD_LIMIT } from '../order-board.constants';
import {
  type AdminOrderView,
  orderBoardSelect,
  toAdminOrderView,
} from '../order-board.view';
import { ListOrdersByRestaurantQuery } from './list-orders-by-restaurant.query';

@QueryHandler(ListOrdersByRestaurantQuery)
export class ListOrdersByRestaurantHandler
  implements IQueryHandler<ListOrdersByRestaurantQuery, AdminOrderView[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: ListOrdersByRestaurantQuery): Promise<AdminOrderView[]> {
    const rows = await this.prisma.order.findMany({
      where: { restaurantId: query.restaurantId },
      select: orderBoardSelect,
      orderBy: { createdAt: 'desc' },
      take: ORDER_BOARD_LIMIT,
    });
    return rows.map(toAdminOrderView);
  }
}
