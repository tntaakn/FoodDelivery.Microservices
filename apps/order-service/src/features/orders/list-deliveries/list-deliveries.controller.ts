import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { AdminOrderView } from '../order-board.view';
import { type DeliveryScope, ListDeliveriesQuery } from './list-deliveries.query';

@Controller('orders')
export class ListDeliveriesController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('deliveries/active')
  async listDeliveries(
    @CurrentUserId() userId: string,
    @CurrentUserRoles() roles: string[],
    @Query('scope') scope?: string,
  ): Promise<AdminOrderView[]> {
    if (!canViewDeliveries(roles)) {
      throw new ForbiddenException('Chỉ tài xế hoặc admin mới được xem bảng giao hàng.');
    }
    // Default to the available board; only `mine` returns this shipper's orders.
    const deliveryScope: DeliveryScope = scope === 'mine' ? 'mine' : 'available';
    return this.queryBus.execute(new ListDeliveriesQuery(userId, deliveryScope));
  }
}

function canViewDeliveries(roles: readonly string[]): boolean {
  return roles.includes('shipper') || roles.includes('admin');
}
