import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  toOrderSnapshotView,
  type UserOrderSnapshotView,
} from '../profile.view';
import { GetMyOrdersQuery } from './get-my-orders.query';

@QueryHandler(GetMyOrdersQuery)
export class GetMyOrdersHandler
  implements IQueryHandler<GetMyOrdersQuery, UserOrderSnapshotView[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetMyOrdersQuery): Promise<UserOrderSnapshotView[]> {
    const rows = await this.prisma.userOrderSnapshot.findMany({
      where: { customerId: query.userId },
      orderBy: { orderedAt: 'desc' },
      take: query.limit,
    });
    return rows.map(toOrderSnapshotView);
  }
}
