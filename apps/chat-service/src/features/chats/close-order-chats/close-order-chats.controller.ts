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
  EVENT_PATTERNS,
  type OrderClosedEvent,
} from '@food-delivery/shared-events';
import { toMessage } from '../../../common/util/to-message';
import { CloseOrderChatsCommand } from './close-order-chats.command';

@Controller()
export class CloseOrderChatsController {
  private readonly logger = new Logger(CloseOrderChatsController.name);

  private static readonly TRANSIENT_DB_CODES = new Set<string>([
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
  ]);

  constructor(private readonly commandBus: CommandBus) {}

  @EventPattern(EVENT_PATTERNS.ORDER_CLOSED)
  async handleOrderClosed(
    @Payload() event: OrderClosedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      await this.commandBus.execute(new CloseOrderChatsCommand(event));
      channel.ack(originalMsg);
    } catch (error) {
      if (this.isTransient(error)) {
        this.logger.error(
          `Lỗi hạ tầng khi đóng chat cho đơn ${event?.orderId}, requeue: ${toMessage(error)}`,
        );
        channel.nack(originalMsg, false, true);
      } else {
        this.logger.error(
          `Bỏ order.closed không thể xử lý (eventId=${event?.eventId}, orderId=${event?.orderId}): ${toMessage(error)}`,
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
      return CloseOrderChatsController.TRANSIENT_DB_CODES.has(error.code);
    }
    return false;
  }
}
