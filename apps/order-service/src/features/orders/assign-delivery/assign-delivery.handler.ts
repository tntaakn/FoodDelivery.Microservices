import { OrderStatus as PrismaOrderStatus } from '@prisma/client';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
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
  constructor(private readonly prisma: PrismaService) {}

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
      throw new ConflictException('Đơn chưa sẵn sàng để nhận giao.');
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
        status: PrismaOrderStatus.DELIVERING,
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
    return toAdminOrderView(row);
  }
}

function canAssign(roles: readonly string[]): boolean {
  return roles.includes('shipper') || roles.includes('admin');
}

function normaliseName(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
