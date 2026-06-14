import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Order } from '../../../domain/order/order.entity';
import {
  OrderRepository,
  type ProcessedEventRef,
} from '../../../domain/order/order.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderMapper } from '../mappers/order.mapper';

@Injectable()
export class PrismaOrderRepository extends OrderRepository {
  private readonly logger = new Logger(PrismaOrderRepository.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /**
   * The idempotency unit-of-work. Both writes happen in ONE transaction:
   *
   *  1. Insert the `ProcessedEvent` ledger row. Its PK is the `eventId`, so a
   *     RabbitMQ redelivery of the SAME event collides here (P2002) and the whole
   *     transaction rolls back — no second order.
   *  2. Insert the order + its lines. `cartId` is UNIQUE, so a second *publish*
   *     for the same cart (a different eventId) collides here instead — the
   *     business-level dedup the cart contract relies on.
   *
   * Either collision surfaces as P2002, which we treat as "already handled"
   * (`created: false`) — not an error. This makes the check-then-insert race-proof
   * without locking: even two concurrent redeliveries can't both commit.
   */
  async createForEvent(
    order: Order,
    event: ProcessedEventRef,
  ): Promise<{ created: boolean }> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.processedEvent.create({
          data: { eventId: event.eventId, eventName: event.eventName },
        });
        await tx.order.create({ data: OrderMapper.toCreateInput(order) });
      });
      return { created: true };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Duplicate eventId or cartId — the work was already done. Idempotent.
        this.logger.warn(
          `Bỏ qua sự kiện trùng (eventId=${event.eventId}, cartId=${order.cartId}): ${
            (error.meta?.target as string[] | undefined)?.join(',') ?? 'unique'
          }.`,
        );
        return { created: false };
      }
      throw error;
    }
  }

  async hasProcessedEvent(eventId: string): Promise<boolean> {
    const row = await this.prisma.processedEvent.findUnique({
      where: { eventId },
      select: { eventId: true },
    });
    return row !== null;
  }

  async findById(id: string): Promise<Order | null> {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    return row ? OrderMapper.toDomain(row) : null;
  }

  async save(order: Order): Promise<void> {
    // Post-creation, only the status is mutable (the lines/total are frozen).
    await this.prisma.order.update({
      where: { id: order.id },
      data: { status: order.status },
    });
  }
}
