import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Prisma, OrderStatus, PaymentMethod } from '@prisma/client';
import {
  OrderStatus as SharedOrderStatus,
  type LineItem,
} from '@food-delivery/shared-types';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { toPrismaJsonItems } from '../profile.view';
import { SyncOrderSnapshotCommand } from './sync-order-snapshot.command';

@CommandHandler(SyncOrderSnapshotCommand)
export class SyncOrderSnapshotHandler
  implements ICommandHandler<SyncOrderSnapshotCommand, void>
{
  private readonly logger = new Logger(SyncOrderSnapshotHandler.name);

  constructor(private readonly prisma: PrismaService) {}

  async execute(command: SyncOrderSnapshotCommand): Promise<void> {
    const { event, eventName } = command;
    const occurredAt = toDate(event.occurredAt);
    const items = normalizeItems(event.items);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.processedEvent.create({
          data: { eventId: event.eventId, eventName },
        });

        await tx.userProfile.upsert({
          where: { userId: event.customerId },
          create: {
            userId: event.customerId,
            roles: ['customer'],
          },
          update: {},
        });

        await tx.userOrderSnapshot.upsert({
          where: { orderId: event.orderId },
          create: {
            orderId: event.orderId,
            cartId: event.cartId,
            customerId: event.customerId,
            restaurantId: event.restaurantId,
            status: OrderStatus[event.status],
            paymentMethod: PaymentMethod[event.paymentMethod],
            totalMinor: event.totalMinor,
            itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
            items: toPrismaJsonItems(items),
            deliveryAddress: event.deliveryAddress,
            orderedAt: occurredAt,
            completedAt: completedAt(event.status, occurredAt),
            cancelledAt: cancelledAt(event.status, occurredAt),
            lastEventAt: occurredAt,
          },
          update: {
            cartId: event.cartId,
            customerId: event.customerId,
            restaurantId: event.restaurantId,
            status: OrderStatus[event.status],
            paymentMethod: PaymentMethod[event.paymentMethod],
            totalMinor: event.totalMinor,
            itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
            items: toPrismaJsonItems(items),
            deliveryAddress: event.deliveryAddress,
            lastEventAt: occurredAt,
            ...(event.status === SharedOrderStatus.COMPLETED
              ? { completedAt: occurredAt }
              : {}),
            ...(event.status === SharedOrderStatus.CANCELLED
              ? { cancelledAt: occurredAt }
              : {}),
          },
        });
      });
      this.logger.log(
        `Synced order snapshot ${event.orderId} for customer ${event.customerId}.`,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        this.logger.warn(
          `Skipped duplicate profile event ${event.eventId} for order ${event.orderId}.`,
        );
        return;
      }
      throw error;
    }
  }
}

function toDate(value: string): Date {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function completedAt(status: string, occurredAt: Date): Date | undefined {
  return status === SharedOrderStatus.COMPLETED ? occurredAt : undefined;
}

function cancelledAt(status: string, occurredAt: Date): Date | undefined {
  return status === SharedOrderStatus.CANCELLED ? occurredAt : undefined;
}

function normalizeItems(items: readonly LineItem[]): LineItem[] {
  return items
    .filter(
      (item) =>
        typeof item.menuItemId === 'string' &&
        typeof item.name === 'string' &&
        Number.isInteger(item.unitMinor) &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0,
    )
    .map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      unitMinor: item.unitMinor,
      quantity: item.quantity,
    }));
}
