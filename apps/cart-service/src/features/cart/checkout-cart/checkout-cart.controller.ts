import { PaymentMethod } from '@food-delivery/shared-types';
import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import type { Request } from 'express';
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
    @Req() req: Request,
  ): Promise<CheckoutResult> {
    return this.commandBus.execute(
      new CheckoutCartCommand(
        userId,
        dto.deliveryAddress,
        dto.paymentMethod ?? PaymentMethod.COD,
        getClientIp(req),
      ),
    );
  }
}

function getClientIp(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = firstForwarded?.split(',')[0]?.trim() || req.ip;
  return ip && ip.length <= 45 ? ip : undefined;
}
