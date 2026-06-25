import { Controller, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import type { UserOrderStatsView } from '../profile.view';
import { GetMyStatsQuery } from './get-my-stats.query';

@Controller('users/me/stats')
export class GetMyStatsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  getStats(@CurrentUserId() userId: string): Promise<UserOrderStatsView> {
    return this.queryBus.execute(new GetMyStatsQuery(userId));
  }
}
