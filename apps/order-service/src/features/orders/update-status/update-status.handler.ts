import { OrderStatus } from '@food-delivery/shared-types';
import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderRepository } from '../../../domain/order/order.repository';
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
  constructor(private readonly orders: OrderRepository) {}

  async execute(command: UpdateStatusCommand): Promise<UpdateStatusResult> {
    const order = await this.orders.findById(command.orderId);
    const canManage = canManageOrders(command.roles);
    if (order === null || (!canManage && order.customerId !== command.customerId)) {
      throw new NotFoundException(`Không tìm thấy đơn hàng '${command.orderId}'.`);
    }

    order.changeStatus(command.status); // throws IllegalStateTransitionError → 409
    await this.orders.save(order);

    return { id: order.id, status: order.status };
  }
}

function canManageOrders(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('restaurant') || roles.includes('shipper');
}
