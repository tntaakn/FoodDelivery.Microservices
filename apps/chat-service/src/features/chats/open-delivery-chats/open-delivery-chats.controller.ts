import { Controller, Logger, ServiceUnavailableException } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  Ctx,
  EventPattern,
  Payload,
  type RmqContext,
} from '@nestjs/microservices';
import { Prisma } from '@prisma/client';
import {
  type DeliveryAssignedEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { toMessage } from '../../../common/util/to-message';
import { OpenDeliveryChatsCommand } from './open-delivery-chats.command';

@Controller()
export class OpenDeliveryChatsController {
  private readonly logger = new Logger(OpenDeliveryChatsController.name);

  private static readonly TRANSIENT_DB_CODES = new Set<string>([
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
  ]);

  constructor(private readonly commandBus: CommandBus) {}

  @EventPattern(EVENT_PATTERNS.DELIVERY_ASSIGNED)
  async handleDeliveryAssigned(
    @Payload() event: DeliveryAssignedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      await this.commandBus.execute(new OpenDeliveryChatsCommand(event));
      channel.ack(originalMsg);
    } catch (error) {
      if (this.isTransient(error)) {
        this.logger.error(
          `Lỗi hạ tầng khi mở chat cho đơn ${event?.orderId}, requeue: ${toMessage(error)}`,
        );
        channel.nack(originalMsg, false, true);
      } else {
        this.logger.error(
          `Bỏ delivery.assigned không thể xử lý (eventId=${event?.eventId}, orderId=${event?.orderId}): ${toMessage(error)}`,
        );
        channel.ack(originalMsg);
      }
    }
  }

  private isTransient(error: unknown): boolean {
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError ||
      error instanceof ServiceUnavailableException
    ) {
      return true;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return OpenDeliveryChatsController.TRANSIENT_DB_CODES.has(error.code);
    }
    return false;
  }
}
