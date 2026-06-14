import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CheckoutCartCommand } from './checkout-cart.command';
import { CheckoutCartDto } from './checkout-cart.dto';
import type { CheckoutResult } from './checkout-cart.handler';

@Controller('cart')
export class CheckoutCartController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('checkout')
  // 202 Accepted: we've accepted the checkout and published the event; the order
  // is created asynchronously by order-service.
  @HttpCode(HttpStatus.ACCEPTED)
  async checkout(
    @CurrentUserId() userId: string,
    @Body() dto: CheckoutCartDto,
  ): Promise<CheckoutResult> {
    return this.commandBus.execute(
      new CheckoutCartCommand(userId, dto.deliveryAddress),
    );
  }
}
