import { Controller, ForbiddenException, Get, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { AdminOrderView } from '../order-board.view';
import { ListOrdersByRestaurantQuery } from './list-orders-by-restaurant.query';

@Controller('orders')
export class ListOrdersByRestaurantController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('restaurant/:restaurantId')
  async listByRestaurant(
    @CurrentUserRoles() roles: string[],
    @Param('restaurantId') restaurantId: string,
  ): Promise<AdminOrderView[]> {
    if (!canViewRestaurantOrders(roles)) {
      throw new ForbiddenException('Chỉ nhà hàng hoặc admin mới được xem bảng đơn này.');
    }
    return this.queryBus.execute(new ListOrdersByRestaurantQuery(restaurantId));
  }
}

function canViewRestaurantOrders(roles: readonly string[]): boolean {
  return roles.includes('restaurant') || roles.includes('admin');
}
