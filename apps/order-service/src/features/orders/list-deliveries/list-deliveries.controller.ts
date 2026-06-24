import { Controller, ForbiddenException, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { AdminOrderView } from '../order-board.view';
import { ListDeliveriesQuery } from './list-deliveries.query';

@Controller('orders')
export class ListDeliveriesController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('deliveries/active')
  async listDeliveries(@CurrentUserRoles() roles: string[]): Promise<AdminOrderView[]> {
    if (!canViewDeliveries(roles)) {
      throw new ForbiddenException('Chỉ tài xế hoặc admin mới được xem bảng giao hàng.');
    }
    return this.queryBus.execute(new ListDeliveriesQuery());
  }
}

function canViewDeliveries(roles: readonly string[]): boolean {
  return roles.includes('shipper') || roles.includes('admin');
}
