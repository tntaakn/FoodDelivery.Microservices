import { Controller, Logger } from '@nestjs/common';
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
  type PaymentCompletedEvent,
} from '@food-delivery/shared-events';
import { toMessage } from '../../../common/util/to-message';
import { ProcessPaymentCompletedCommand } from './process-payment-completed.command';

@Controller()
export class ProcessPaymentCompletedController {
  private readonly logger = new Logger(ProcessPaymentCompletedController.name);

  private static readonly TRANSIENT_DB_CODES = new Set<string>([
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
  ]);

  constructor(private readonly commandBus: CommandBus) {}

  @EventPattern(EVENT_PATTERNS.PAYMENT_COMPLETED)
  async handlePaymentCompleted(
    @Payload() event: PaymentCompletedEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      await this.commandBus.execute(new ProcessPaymentCompletedCommand(event));
      channel.ack(originalMsg);
    } catch (error) {
      if (this.isTransient(error)) {
        this.logger.error(
          `Lỗi hạ tầng khi xử lý payment.completed (orderId=${event?.orderId}), requeue: ${toMessage(error)}`,
        );
        channel.nack(originalMsg, false, true);
      } else {
        this.logger.error(
          `Bỏ payment.completed không thể xử lý (eventId=${event?.eventId}, orderId=${event?.orderId}): ${toMessage(error)}`,
        );
        channel.ack(originalMsg);
      }
    }
  }

  private isTransient(error: unknown): boolean {
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError
    ) {
      return true;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return ProcessPaymentCompletedController.TRANSIENT_DB_CODES.has(error.code);
    }
    return false;
  }
}
