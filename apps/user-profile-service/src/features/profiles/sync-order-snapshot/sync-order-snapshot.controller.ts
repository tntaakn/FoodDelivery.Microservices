import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, Payload, type RmqContext } from '@nestjs/microservices';
import {
  EVENT_PATTERNS,
  type OrderCreatedEvent,
  type OrderStatusChangedEvent,
} from '@food-delivery/shared-events';
import { consumeWithRetry } from '../../../common/messaging/consume-with-retry';
import { isTransientDbError } from '../../../common/messaging/transient-error';
import { RabbitGateway } from '../../../infrastructure/messaging/rabbit.gateway';
import { SyncOrderSnapshotCommand } from './sync-order-snapshot.command';

@Controller()
export class SyncOrderSnapshotController {
  private readonly logger = new Logger(SyncOrderSnapshotController.name);
  private readonly queue: string;

  constructor(
    private readonly commandBus: CommandBus,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_USER_PROFILE_QUEUE',
      'user_profile_queue',
    );
  }

  @EventPattern(EVENT_PATTERNS.ORDER_CREATED)
  async handleOrderCreated(
    @Payload() event: OrderCreatedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await this.handleEvent(EVENT_PATTERNS.ORDER_CREATED, event, context);
  }

  @EventPattern(EVENT_PATTERNS.ORDER_STATUS_CHANGED)
  async handleOrderStatusChanged(
    @Payload() event: OrderStatusChangedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await this.handleEvent(EVENT_PATTERNS.ORDER_STATUS_CHANGED, event, context);
  }

  private async handleEvent(
    eventName: string,
    event: OrderCreatedEvent | OrderStatusChangedEvent,
    context: RmqContext,
  ): Promise<void> {
    await consumeWithRetry({
      context,
      queue: this.queue,
      rabbit: this.rabbit,
      logger: this.logger,
      isTransient: isTransientDbError,
      describe: () => `${eventName} orderId=${event?.orderId}`,
      run: () => this.commandBus.execute(new SyncOrderSnapshotCommand(eventName, event)),
    });
  }
}
