import { Controller, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { GetOrdersQuery } from './get-orders.query';
import type { OrderSummaryView } from './get-orders.handler';

@Controller('orders')
export class GetOrdersController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async getOrders(@CurrentUserId() customerId: string): Promise<OrderSummaryView[]> {
    return this.queryBus.execute(new GetOrdersQuery(customerId));
  }
}
