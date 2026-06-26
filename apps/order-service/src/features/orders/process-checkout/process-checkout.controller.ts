import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, Payload, type RmqContext } from '@nestjs/microservices';
import {
  type CartCheckoutEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { consumeWithRetry } from '../../../common/messaging/consume-with-retry';
import { isTransientDbError } from '../../../common/messaging/transient-error';
import { RabbitGateway } from '../../../infrastructure/messaging/rabbit.gateway';
import { ProcessCheckoutCommand } from './process-checkout.command';

/**
 * RabbitMQ consumer for CartCheckoutEvent (manual ack). The ack/retry policy now
 * lives in `consumeWithRetry`:
 *  - success / idempotent skip          -> ack
 *  - transient infra fault (DB down)    -> delayed retry with backoff (not a tight requeue)
 *  - poison OR retries exhausted        -> parked in the DLQ (not silently dropped)
 *
 * Idempotency (ProcessedEvent + cartId UNIQUE) keeps redeliveries safe.
 */
@Controller()
export class ProcessCheckoutController {
  private readonly logger = new Logger(ProcessCheckoutController.name);
  private readonly queue: string;

  constructor(
    private readonly commandBus: CommandBus,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_CART_CHECKOUT_QUEUE',
      QUEUE_NAMES.CART_CHECKOUT,
    );
  }

  @EventPattern(EVENT_PATTERNS.CART_CHECKOUT)
  async handleCartCheckout(
    @Payload() event: CartCheckoutEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await consumeWithRetry({
      context,
      queue: this.queue,
      rabbit: this.rabbit,
      logger: this.logger,
      isTransient: isTransientDbError,
      describe: () => `cart.checkout cartId=${event?.cartId}`,
      run: () => this.commandBus.execute(new ProcessCheckoutCommand(event)),
    });
  }
}
