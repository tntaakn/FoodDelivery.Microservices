import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { Ctx, EventPattern, Payload, type RmqContext } from '@nestjs/microservices';
import {
  EVENT_PATTERNS,
  type MenuItemUpdatedEvent,
} from '@food-delivery/shared-events';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { consumeWithRetry } from '../../../common/messaging/consume-with-retry';
import { isTransientCartError } from '../../../common/messaging/transient-error';
import { RabbitGateway } from '../../../infrastructure/messaging/rabbit.gateway';
import { ApplyMenuItemUpdateCommand } from './apply-menu-item-update.command';

/**
 * RabbitMQ consumer for MenuItemUpdatedEvent (restaurant-service → cart-service),
 * with the same dead-letter + delayed-retry policy as every other consumer.
 */
@Controller()
export class ApplyMenuItemUpdateController {
  private readonly logger = new Logger(ApplyMenuItemUpdateController.name);
  private readonly queue: string;

  constructor(
    private readonly commandBus: CommandBus,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_MENU_ITEM_UPDATED_QUEUE',
      QUEUE_NAMES.MENU_ITEM_UPDATED,
    );
  }

  @EventPattern(EVENT_PATTERNS.MENU_ITEM_UPDATED)
  async handleMenuItemUpdated(
    @Payload() event: MenuItemUpdatedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    await consumeWithRetry({
      context,
      queue: this.queue,
      rabbit: this.rabbit,
      logger: this.logger,
      isTransient: isTransientCartError,
      describe: () => `menu.item.updated item=${event?.menuItemId}`,
      run: () => this.commandBus.execute(new ApplyMenuItemUpdateCommand(event)),
    });
  }
}
