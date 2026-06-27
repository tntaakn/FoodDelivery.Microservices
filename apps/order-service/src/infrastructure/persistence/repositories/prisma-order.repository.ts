import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { OutboxMessageInput } from '@food-delivery/shared-messaging';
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
   * The idempotency + outbox unit-of-work. All writes happen in ONE transaction:
   *
   *  1. Insert the `ProcessedEvent` ledger row (PK = `eventId`) — a redelivery of
   *     the SAME event collides (P2002) and the whole transaction rolls back.
   *  2. Insert the order + its lines. `cartId` is UNIQUE, so a second *publish*
   *     for the same cart (a different eventId) collides here instead.
   *  3. Insert the outbox rows for the integration events to emit — committed
   *     atomically with the order, so the order.created event can never be lost.
   *
   * Either collision surfaces as P2002 → treated as "already handled"
   * (`created: false`), making the consumer race-proof without locking.
   */
  async createForEvent(
    order: Order,
    event: ProcessedEventRef,
    outbox: OutboxMessageInput[],
  ): Promise<{ created: boolean }> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.processedEvent.create({
          data: { eventId: event.eventId, eventName: event.eventName },
        });
        await tx.order.create({ data: OrderMapper.toCreateInput(order) });
        await this.enqueueOutbox(tx, outbox);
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

  /**
   * Persist a mutation + enqueue its outbox events atomically, guarded by the
   * aggregate's loaded `version`. The conditional update both prevents lost
   * updates (two shippers, a handoff racing the timeout sweep) AND keeps the
   * state change atomic with the event it must emit.
   */
  async save(order: Order, outbox: OutboxMessageInput[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { id: order.id, version: order.version },
        data: {
          status: order.status,
          assignedShipperId: order.assignedShipperId,
          assignedShipperName: order.assignedShipperName,
          restaurantHandoffConfirmedAt: order.restaurantHandoffConfirmedAt,
          shipperPickupConfirmedAt: order.shipperPickupConfirmedAt,
          version: { increment: 1 },
        },
      });
      if (result.count !== 1) {
        throw new ConflictException(
          'Đơn đã được cập nhật bởi một thao tác khác, vui lòng thử lại.',
        );
      }
      await this.enqueueOutbox(tx, outbox);
    });
  }

  async findPendingPaymentsOlderThan(cutoff: Date, limit: number): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: { status: 'PENDING', createdAt: { lt: cutoff } },
      include: { items: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => OrderMapper.toDomain(row));
  }

  async findUnconfirmedOrdersOlderThan(cutoff: Date, limit: number): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: { status: 'CONFIRMING', createdAt: { lt: cutoff } },
      include: { items: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => OrderMapper.toDomain(row));
  }

  private async enqueueOutbox(
    tx: Prisma.TransactionClient,
    outbox: OutboxMessageInput[],
  ): Promise<void> {
    if (outbox.length === 0) return;
    await tx.outboxMessage.createMany({
      data: outbox.map((message) => ({
        eventId: message.eventId,
        eventName: message.eventName,
        queue: message.queue,
        payload: message.payload as Prisma.InputJsonValue,
      })),
    });
  }
}
