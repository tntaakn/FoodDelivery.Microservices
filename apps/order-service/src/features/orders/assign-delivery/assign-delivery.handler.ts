import { OrderStatus as PrismaOrderStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderChatEventPublisher } from '../../../infrastructure/messaging/order-chat-event.publisher';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  type AdminOrderView,
  orderBoardSelect,
  toAdminOrderView,
} from '../order-board.view';
import { AssignDeliveryCommand } from './assign-delivery.command';

@CommandHandler(AssignDeliveryCommand)
export class AssignDeliveryHandler
  implements ICommandHandler<AssignDeliveryCommand, AdminOrderView>
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly chatEvents: OrderChatEventPublisher,
  ) {}

  async execute(command: AssignDeliveryCommand): Promise<AdminOrderView> {
    if (!canAssign(command.roles)) {
      throw new ForbiddenException('Chỉ tài xế hoặc admin mới được nhận đơn giao.');
    }

    const existing = await this.prisma.order.findUnique({
      where: { id: command.orderId },
      select: { id: true, status: true, assignedShipperId: true },
    });
    if (existing === null) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }
    if (existing.status !== PrismaOrderStatus.COOKING) {
      throw new ConflictException('Đơn chưa ở trạng thái đang chuẩn bị.');
    }
    if (existing.assignedShipperId !== null) {
      throw new ConflictException('Đơn đã được tài xế khác nhận.');
    }

    const updated = await this.prisma.order.updateMany({
      where: {
        id: command.orderId,
        status: PrismaOrderStatus.COOKING,
        assignedShipperId: null,
      },
      data: {
        assignedShipperId: command.shipperId,
        assignedShipperName: normaliseName(command.shipperName) ?? command.shipperId,
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Đơn đã được cập nhật bởi người khác.');
    }

    const row = await this.prisma.order.findUniqueOrThrow({
      where: { id: command.orderId },
      select: orderBoardSelect,
    });
    const view = toAdminOrderView(row);
    const occurredAt = new Date().toISOString();
    await this.chatEvents.publishDeliveryAssigned({
      eventId: randomUUID(),
      orderId: view.id,
      customerId: view.customerId,
      restaurantId: view.restaurantId,
      shipperId: view.assignedShipperId ?? command.shipperId,
      shipperName: view.assignedShipperName ?? undefined,
      occurredAt,
    });

    return view;
  }
}

function canAssign(roles: readonly string[]): boolean {
  return roles.includes('shipper') || roles.includes('admin');
}

function normaliseName(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
