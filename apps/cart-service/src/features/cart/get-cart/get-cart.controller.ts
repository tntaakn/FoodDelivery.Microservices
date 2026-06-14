import { Controller, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import type { CartView } from '../cart-view';
import { GetCartQuery } from './get-cart.query';

@Controller('cart')
export class GetCartController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async getCart(@CurrentUserId() userId: string): Promise<CartView> {
    return this.queryBus.execute(new GetCartQuery(userId));
  }
}
