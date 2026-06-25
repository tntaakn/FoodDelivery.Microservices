import { Controller, Get, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import type { UserOrderSnapshotView } from '../profile.view';
import { GetMyOrdersQuery } from './get-my-orders.query';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

@Controller('users/me/orders')
export class GetMyOrdersController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  getOrders(
    @CurrentUserId() userId: string,
    @Query('limit') rawLimit?: string,
  ): Promise<UserOrderSnapshotView[]> {
    return this.queryBus.execute(
      new GetMyOrdersQuery(userId, parseLimit(rawLimit)),
    );
  }
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) return DEFAULT_LIMIT;
  return Math.min(value, MAX_LIMIT);
}
