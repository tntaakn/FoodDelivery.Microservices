import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, Payload, type RmqContext } from '@nestjs/microservices';
import {
  EVENT_PATTERNS,
  type PaymentCompletedEvent,
} from '@food-delivery/shared-events';
import { consumeWithRetry } from '../../../common/messaging/consume-with-retry';
import { isTransientDbError } from '../../../common/messaging/transient-error';
import { RabbitGateway } from '../../../infrastructure/messaging/rabbit.gateway';
import { ProcessPaymentCompletedCommand } from './process-payment-completed.command';

@Controller()
export class ProcessPaymentCompletedController {
  private readonly logger = new Logger(ProcessPaymentCompletedController.name);
  private readonly queue: string;

  constructor(
    private readonly commandBus: CommandBus,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_PAYMENT_COMPLETED_QUEUE',
      'payment_completed_queue',
    );
  }

  @EventPattern(EVENT_PATTERNS.PAYMENT_COMPLETED)
  async handlePaymentCompleted(
    @Payload() event: PaymentCompletedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await consumeWithRetry({
      context,
      queue: this.queue,
      rabbit: this.rabbit,
      logger: this.logger,
      isTransient: isTransientDbError,
      describe: () => `payment.completed orderId=${event?.orderId}`,
      run: () => this.commandBus.execute(new ProcessPaymentCompletedCommand(event)),
    });
  }
}
