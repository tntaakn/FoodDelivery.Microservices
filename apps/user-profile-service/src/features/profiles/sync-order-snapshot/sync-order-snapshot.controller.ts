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
  type OrderCreatedEvent,
  type OrderStatusChangedEvent,
} from '@food-delivery/shared-events';
import { toMessage } from '../../../common/util/to-message';
import { SyncOrderSnapshotCommand } from './sync-order-snapshot.command';

@Controller()
export class SyncOrderSnapshotController {
  private readonly logger = new Logger(SyncOrderSnapshotController.name);

  private static readonly TRANSIENT_DB_CODES = new Set<string>([
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
  ]);

  constructor(private readonly commandBus: CommandBus) {}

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
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      await this.commandBus.execute(new SyncOrderSnapshotCommand(eventName, event));
      channel.ack(originalMsg);
    } catch (error) {
      if (this.isTransient(error)) {
        this.logger.error(
          `Infrastructure error syncing profile order ${event?.orderId}, requeue: ${toMessage(error)}`,
        );
        channel.nack(originalMsg, false, true);
      } else {
        this.logger.error(
          `Dropping profile event ${eventName} (eventId=${event?.eventId}, orderId=${event?.orderId}): ${toMessage(error)}`,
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
      return SyncOrderSnapshotController.TRANSIENT_DB_CODES.has(error.code);
    }
    return false;
  }
}
