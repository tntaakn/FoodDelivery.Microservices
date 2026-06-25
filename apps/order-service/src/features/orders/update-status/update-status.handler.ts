import { OrderStatus } from '@food-delivery/shared-types';
import { randomUUID } from 'crypto';
import { OrderStatus as PrismaOrderStatus, Prisma } from '@prisma/client';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderRepository } from '../../../domain/order/order.repository';
import { OrderChatEventPublisher } from '../../../infrastructure/messaging/order-chat-event.publisher';
import { OrderProfileEventPublisher } from '../../../infrastructure/messaging/order-profile-event.publisher';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  orderBoardSelect,
  toAdminOrderView,
} from '../order-board.view';
import {
  orderBoardToStatusChangedEvent,
  toOrderStatusChangedEvent,
} from '../order-profile-events';
import { UpdateStatusCommand } from './update-status.command';

export interface UpdateStatusResult {
  id: string;
  status: OrderStatus;
}

/**
 * Advance (or cancel) an order along its lifecycle. Owner-scoped: an order that
 * doesn't exist OR belongs to another customer both yield 404 (we never disclose
 * other customers' orders). The legality of the transition itself lives in the
 * domain (`order.changeStatus`) → an illegal move surfaces as 409.
 *
 * NB: role-based authorization (only a restaurant/admin advances status; only the
 * customer cancels) is still coarse here: customers remain owner-scoped, while
 * operational roles can drive the same state machine for restaurant/shipper UI.
 */
@CommandHandler(UpdateStatusCommand)
export class UpdateStatusHandler
  implements ICommandHandler<UpdateStatusCommand, UpdateStatusResult>
{
  constructor(
    private readonly orders: OrderRepository,
    private readonly chatEvents: OrderChatEventPublisher,
    private readonly profileEvents: OrderProfileEventPublisher,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: UpdateStatusCommand): Promise<UpdateStatusResult> {
    if (command.status === OrderStatus.DELIVERING) {
      const handoffResult = await this.confirmDeliveryHandoff(command);
      if (handoffResult !== null) return handoffResult;
    }

    const order = await this.orders.findById(command.orderId);
    const canManage = canManageOrders(command.roles);
    if (order === null || (!canManage && order.customerId !== command.customerId)) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }

    const previousStatus = order.status;
    order.changeStatus(command.status); // throws IllegalStateTransitionError → 409
    await this.orders.save(order);

    if (previousStatus !== order.status) {
      await this.profileEvents.publishOrderStatusChanged(
        toOrderStatusChangedEvent(
          order,
          previousStatus,
          randomUUID(),
          new Date().toISOString(),
        ),
      );
    }

    if (isTerminal(order.status) && previousStatus !== order.status) {
      await this.chatEvents.publishOrderClosed({
        eventId: randomUUID(),
        orderId: order.id,
        status: order.status,
        occurredAt: new Date().toISOString(),
      });
    }

    return { id: order.id, status: order.status };
  }

  private async confirmDeliveryHandoff(
    command: UpdateStatusCommand,
  ): Promise<UpdateStatusResult | null> {
    const existing = await this.prisma.order.findUnique({
      where: { id: command.orderId },
      select: {
        id: true,
        customerId: true,
        status: true,
        assignedShipperId: true,
        restaurantHandoffConfirmedAt: true,
        shipperPickupConfirmedAt: true,
      },
    });
    const canManage = canManageOrders(command.roles);
    if (
      existing === null ||
      (!canManage && existing.customerId !== command.customerId)
    ) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }
    if (existing.status !== PrismaOrderStatus.COOKING) {
      return null;
    }
    if (!canConfirmDeliveryHandoff(command.roles)) {
      throw new ForbiddenException(
        'Chỉ nhà hàng, tài xế hoặc admin mới được xác nhận bàn giao.',
      );
    }
    if (existing.assignedShipperId === null) {
      throw new ConflictException('Chưa có tài xế nhận đơn.');
    }

    const now = new Date();
    const data: Prisma.OrderUpdateManyMutationInput = {};
    if (command.roles.includes('admin')) {
      if (existing.restaurantHandoffConfirmedAt === null) {
        data.restaurantHandoffConfirmedAt = now;
      }
      if (existing.shipperPickupConfirmedAt === null) {
        data.shipperPickupConfirmedAt = now;
      }
    } else {
      if (
        command.roles.includes('restaurant') &&
        existing.restaurantHandoffConfirmedAt === null
      ) {
        data.restaurantHandoffConfirmedAt = now;
      }
      if (command.roles.includes('shipper')) {
        if (existing.assignedShipperId !== command.customerId) {
          throw new ForbiddenException('Chỉ tài xế đã nhận đơn này mới được xác nhận lấy hàng.');
        }
        if (existing.shipperPickupConfirmedAt === null) {
          data.shipperPickupConfirmedAt = now;
        }
      }
    }

    if (Object.keys(data).length === 0) {
      const promoted = await this.prisma.order.updateMany({
        where: {
          id: command.orderId,
          status: PrismaOrderStatus.COOKING,
          restaurantHandoffConfirmedAt: { not: null },
          shipperPickupConfirmedAt: { not: null },
        },
        data: { status: PrismaOrderStatus.DELIVERING },
      });
      const row = await this.prisma.order.findUniqueOrThrow({
        where: { id: command.orderId },
        select: orderBoardSelect,
      });
      const view = toAdminOrderView(row);
      if (promoted.count === 1) {
        await this.profileEvents.publishOrderStatusChanged(
          orderBoardToStatusChangedEvent(
            view,
            OrderStatus.COOKING,
            randomUUID(),
            new Date().toISOString(),
          ),
        );
      }
      return { id: view.id, status: view.status };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: command.orderId,
          status: PrismaOrderStatus.COOKING,
          assignedShipperId: { not: null },
        },
        data,
      });
      if (updated.count !== 1) {
        throw new ConflictException('Đơn đã được cập nhật bởi người khác.');
      }

      const promoted = await tx.order.updateMany({
        where: {
          id: command.orderId,
          status: PrismaOrderStatus.COOKING,
          restaurantHandoffConfirmedAt: { not: null },
          shipperPickupConfirmedAt: { not: null },
        },
        data: { status: PrismaOrderStatus.DELIVERING },
      });
      const row = await tx.order.findUniqueOrThrow({
        where: { id: command.orderId },
        select: orderBoardSelect,
      });
      return {
        view: toAdminOrderView(row),
        statusChanged: promoted.count === 1,
      };
    });

    if (result.statusChanged) {
      await this.profileEvents.publishOrderStatusChanged(
        orderBoardToStatusChangedEvent(
          result.view,
          OrderStatus.COOKING,
          randomUUID(),
          new Date().toISOString(),
        ),
      );
    }

    return { id: result.view.id, status: result.view.status };
  }
}

function canManageOrders(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('restaurant') || roles.includes('shipper');
}

function canConfirmDeliveryHandoff(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('restaurant') || roles.includes('shipper');
}

function isTerminal(status: OrderStatus): status is Extract<OrderStatus, 'COMPLETED' | 'CANCELLED'> {
  return status === OrderStatus.COMPLETED || status === OrderStatus.CANCELLED;
}
