import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderRepository } from '../../../domain/order/order.repository';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { assertCanAssignDelivery } from '../order-authorization';
import {
  type AdminOrderView,
  orderBoardSelect,
  toAdminOrderView,
} from '../order-board.view';
import { AssignDeliveryCommand } from './assign-delivery.command';

/**
 * A shipper claims a COOKING/preparing order. Now driven through the aggregate
 * (`order.assignShipper`) instead of a conditional `updateMany`: the "COOKING +
 * not-yet-assigned" rule lives in the domain, and the two-shippers race is
 * resolved by the optimistic `version` check in `repository.save` (the loser gets
 * a 409). `delivery.assigned` is enqueued to the outbox in that same transaction
 * and relayed with confirms — so chat-service reliably opens the conversations.
 */
@CommandHandler(AssignDeliveryCommand)
export class AssignDeliveryHandler
  implements ICommandHandler<AssignDeliveryCommand, AdminOrderView>
{
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OrderOutboxFactory,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: AssignDeliveryCommand): Promise<AdminOrderView> {
    assertCanAssignDelivery({
      userId: command.shipperId,
      roles: command.roles,
      restaurantId: null,
    });

    const order = await this.orders.findById(command.orderId);
    if (order === null) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }

    // Domain enforces "COOKING + not already claimed" (→ 409 on violation).
    order.assignShipper(command.shipperId, command.shipperName ?? null);
    await this.orders.save(order, [this.outbox.deliveryAssigned(order)]);

    // Reload the denormalized board row so the response keeps its exact shape
    // (display labels + timestamps the board UI expects).
    const row = await this.prisma.order.findUniqueOrThrow({
      where: { id: command.orderId },
      select: orderBoardSelect,
    });
    return toAdminOrderView(row);
  }
}
