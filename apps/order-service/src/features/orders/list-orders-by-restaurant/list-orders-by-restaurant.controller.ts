import { Controller, ForbiddenException, Get, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { AdminOrderView } from '../order-board.view';
import { ListOrdersByRestaurantQuery } from './list-orders-by-restaurant.query';

@Controller('orders')
export class ListOrdersByRestaurantController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('restaurant/:restaurantId')
  async listByRestaurant(
    @CurrentUserRoles() roles: string[],
    @CurrentRestaurantId() ownRestaurantId: string | null,
    @Param('restaurantId') restaurantId: string,
  ): Promise<AdminOrderView[]> {
    assertCanViewRestaurantBoard(roles, ownRestaurantId, restaurantId);
    return this.queryBus.execute(new ListOrdersByRestaurantQuery(restaurantId));
  }
}

/**
 * A restaurant board is RESOURCE-OWNED, not just role-gated. Admins may view any
 * restaurant's board, but a `restaurant`-role user may only view the board of the
 * restaurant their token owns — the gateway-injected `x-restaurant-id` (from the
 * Keycloak `restaurant_id` claim) must equal the requested id. This stops one
 * operator from listing another restaurant's orders.
 */
function assertCanViewRestaurantBoard(
  roles: readonly string[],
  ownRestaurantId: string | null,
  requestedRestaurantId: string,
): void {
  if (roles.includes('admin')) return;
  if (
    roles.includes('restaurant') &&
    ownRestaurantId !== null &&
    ownRestaurantId === requestedRestaurantId
  ) {
    return;
  }
  throw new ForbiddenException('Bạn chỉ được xem bảng đơn của nhà hàng mình quản lý.');
}
