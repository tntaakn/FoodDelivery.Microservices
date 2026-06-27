import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderStatus } from '@food-delivery/shared-types';
import type { OutboxMessageInput } from '@food-delivery/shared-messaging';
import { Order } from '../../../domain/order/order.entity';
import { OrderRepository } from '../../../domain/order/order.repository';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import {
  type OrderActor,
  assertCanManageOrder,
  hasRole,
  isAssignedShipper,
  isOwningRestaurant,
} from '../order-authorization';
import { UpdateStatusCommand } from './update-status.command';

export interface UpdateStatusResult {
  id: string;
  status: OrderStatus;
}

/**
 * Advance (or cancel) an order along its lifecycle through the AGGREGATE — no more
 * raw `updateMany`/`$transaction` around the domain. Two upgrades over the old
 * handler:
 *  - **Resource ownership**: `assertCanManageOrder` checks THIS order's owner
 *    (restaurant that owns it / assigned shipper / customer), not just a role.
 *  - **Transactional outbox**: the status-changed (and, when terminal, the
 *    order.closed) events are persisted with the change and relayed with confirms.
 *
 * The DELIVERING transition is the two-sided pickup handoff: the restaurant
 * confirms its side, the assigned shipper confirms theirs, and the aggregate
 * promotes to DELIVERING only once both are in.
 */
@CommandHandler(UpdateStatusCommand)
export class UpdateStatusHandler
  implements ICommandHandler<UpdateStatusCommand, UpdateStatusResult>
{
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OrderOutboxFactory,
  ) {}

  async execute(command: UpdateStatusCommand): Promise<UpdateStatusResult> {
    const order = await this.orders.findById(command.orderId);
    if (order === null) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }

    const actor: OrderActor = {
      userId: command.userId,
      roles: command.roles,
      restaurantId: command.restaurantId,
    };
    assertCanManageOrder(order, actor); // 403 / 404 by resource ownership

    if (command.status === OrderStatus.DELIVERING) {
      return this.confirmDeliveryHandoff(order, actor);
    }

    // Restaurant acceptance gate: moving an order out of CONFIRMING ("chờ nhà
    // hàng xác nhận") into COOKING is the restaurant accepting it. Only the
    // owning restaurant or an admin may do that — never the customer, even
    // though they own the order.
    if (
      command.status === OrderStatus.COOKING &&
      order.status === OrderStatus.CONFIRMING &&
      !hasRole(actor, 'admin') &&
      !isOwningRestaurant(order, actor)
    ) {
      throw new ForbiddenException(
        'Chỉ nhà hàng sở hữu đơn hoặc admin mới xác nhận đơn.',
      );
    }

    const previousStatus = order.status;
    order.changeStatus(command.status); // no-op if same; 409 if illegal

    if (previousStatus !== order.status) {
      const outbox: OutboxMessageInput[] = [
        this.outbox.orderStatusChanged(order, previousStatus),
      ];
      if (isTerminal(order.status)) {
        outbox.push(this.outbox.orderClosed(order));
      }
      await this.orders.save(order, outbox);
    }

    return { id: order.id, status: order.status };
  }

  /**
   * Record the caller's side of the pickup handoff. The aggregate promotes to
   * DELIVERING once BOTH the restaurant and the assigned shipper have confirmed.
   */
  private async confirmDeliveryHandoff(
    order: Order,
    actor: OrderActor,
  ): Promise<UpdateStatusResult> {
    // Idempotent: re-asking for DELIVERING once already DELIVERING is a no-op.
    if (order.status === OrderStatus.DELIVERING) {
      return { id: order.id, status: order.status };
    }

    const previousStatus = order.status;
    const beforeRestaurant = order.restaurantHandoffConfirmedAt;
    const beforeShipper = order.shipperPickupConfirmedAt;
    const now = new Date();
    let confirmed = false;

    if (hasRole(actor, 'admin')) {
      order.confirmRestaurantHandoff(now);
      order.confirmShipperPickup(now);
      confirmed = true;
    } else {
      if (isOwningRestaurant(order, actor)) {
        order.confirmRestaurantHandoff(now);
        confirmed = true;
      }
      if (isAssignedShipper(order, actor)) {
        order.confirmShipperPickup(now);
        confirmed = true;
      }
    }

    if (!confirmed) {
      throw new ForbiddenException(
        'Chỉ nhà hàng sở hữu đơn, tài xế được phân công, hoặc admin mới xác nhận bàn giao.',
      );
    }

    const changed =
      order.status !== previousStatus ||
      order.restaurantHandoffConfirmedAt !== beforeRestaurant ||
      order.shipperPickupConfirmedAt !== beforeShipper;

    if (changed) {
      const outbox: OutboxMessageInput[] = [];
      if (order.status !== previousStatus) {
        outbox.push(this.outbox.orderStatusChanged(order, previousStatus));
      }
      await this.orders.save(order, outbox);
    }

    return { id: order.id, status: order.status };
  }
}

function isTerminal(
  status: OrderStatus,
): status is Extract<OrderStatus, 'COMPLETED' | 'CANCELLED'> {
  return status === OrderStatus.COMPLETED || status === OrderStatus.CANCELLED;
}
