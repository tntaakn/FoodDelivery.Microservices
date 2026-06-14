import { Controller, Get, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { GetOrderQuery } from './get-order.query';
import type { OrderDetailView } from './get-order.handler';

@Controller('orders')
export class GetOrderController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get(':id')
  async getOrder(
    @CurrentUserId() customerId: string,
    @Param('id') id: string,
  ): Promise<OrderDetailView> {
    return this.queryBus.execute(new GetOrderQuery(id, customerId));
  }
}
