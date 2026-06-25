import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  buildUserOrderStats,
  type UserOrderStatsView,
} from '../profile.view';
import { GetMyStatsQuery } from './get-my-stats.query';

@QueryHandler(GetMyStatsQuery)
export class GetMyStatsHandler
  implements IQueryHandler<GetMyStatsQuery, UserOrderStatsView>
{
  constructor(private readonly prisma: PrismaService) {}

  execute(query: GetMyStatsQuery): Promise<UserOrderStatsView> {
    return buildUserOrderStats(this.prisma, query.userId);
  }
}
