import { randomUUID } from 'node:crypto';
import { BadRequestException, Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { CartCheckoutEvent } from '@food-delivery/shared-events';
import type { PaymentMethod } from '@food-delivery/shared-types';
import { toMessage } from '../../../common/util/to-message';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { CartEventPublisher } from '../../../infrastructure/messaging/cart-event.publisher';
import { CheckoutCartCommand } from './checkout-cart.command';

/** Summary returned to the client once the checkout event has been published. */
export interface CheckoutResult {
  cartId: string;
  restaurantId: string;
  totalMinor: number;
  itemCount: number;
  paymentMethod: PaymentMethod;
  status: 'CHECKOUT_INITIATED';
}

@CommandHandler(CheckoutCartCommand)
export class CheckoutCartHandler
  implements ICommandHandler<CheckoutCartCommand, CheckoutResult>
{
  private readonly logger = new Logger(CheckoutCartHandler.name);

  constructor(
    private readonly carts: CartRepository,
    private readonly publisher: CartEventPublisher,
  ) {}

  async execute(command: CheckoutCartCommand): Promise<CheckoutResult> {
    const cart = await this.carts.load(command.userId);
    const restaurantId = cart.restaurantId;
    if (cart.isEmpty || !restaurantId) {
      throw new BadRequestException('Giỏ hàng trống, không thể thanh toán.');
    }

    // Fresh cartId per checkout (the chosen idempotency model): it's the business
    // key order-service enforces UNIQUE on; eventId guards broker redelivery.
    const cartId = randomUUID();
    const event: CartCheckoutEvent = {
      eventId: randomUUID(),
      cartId,
      customerId: command.userId, // from the trusted x-user-id header, never the body
      restaurantId,
      items: cart.toLineItems(),
      totalMinor: cart.totalMinor, // server-authoritative (Bước 4.3)
      deliveryAddress: command.deliveryAddress,
      paymentMethod: command.paymentMethod,
      customerIp: command.customerIp,
      occurredAt: new Date().toISOString(),
    };

    // Emit FIRST. If the broker is down/unreachable this throws (503, bounded by
    // the publish timeout) and we DON'T clear the cart, so the user can retry
    // without losing it. We deliberately do NOT call order-service directly
    // (Bước 4.4) — the event is the only coupling.
    await this.publisher.publishCheckout(event);

    // Clearing is BEST-EFFORT now that the event is out: a Redis blip on delete
    // must NOT surface as a 503, or the user would retry checkout and — since the
    // cartId is fresh per checkout (decision #4) — emit a SECOND event with a new
    // cartId that order-service can't dedupe → a duplicate order. A missed delete
    // is harmless: the cart self-evicts via its TTL.
    try {
      await this.carts.delete(command.userId);
    } catch (error) {
      this.logger.warn(
        `Đã phát checkout (cart ${cartId}) nhưng xoá giỏ thất bại, sẽ tự hết hạn theo TTL: ${toMessage(error)}`,
      );
    }

    return {
      cartId,
      restaurantId,
      totalMinor: event.totalMinor,
      itemCount: event.items.length,
      paymentMethod: event.paymentMethod,
      status: 'CHECKOUT_INITIATED',
    };
  }
}
