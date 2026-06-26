import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, Payload, type RmqContext } from '@nestjs/microservices';
import {
  type DeliveryAssignedEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { consumeWithRetry } from '../../../common/messaging/consume-with-retry';
import { isTransientDbError } from '../../../common/messaging/transient-error';
import { RabbitGateway } from '../../../infrastructure/messaging/rabbit.gateway';
import { OpenDeliveryChatsCommand } from './open-delivery-chats.command';

@Controller()
export class OpenDeliveryChatsController {
  private readonly logger = new Logger(OpenDeliveryChatsController.name);
  private readonly queue: string;

  constructor(
    private readonly commandBus: CommandBus,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_CHAT_LIFECYCLE_QUEUE',
      QUEUE_NAMES.CHAT_LIFECYCLE,
    );
  }

  @EventPattern(EVENT_PATTERNS.DELIVERY_ASSIGNED)
  async handleDeliveryAssigned(
    @Payload() event: DeliveryAssignedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await consumeWithRetry({
      context,
      queue: this.queue,
      rabbit: this.rabbit,
      logger: this.logger,
      isTransient: isTransientDbError,
      describe: () => `delivery.assigned orderId=${event?.orderId}`,
      run: () => this.commandBus.execute(new OpenDeliveryChatsCommand(event)),
    });
  }
}
