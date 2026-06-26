import { ForbiddenException } from '@nestjs/common';

/**
 * Resource-ownership gate for MUTATING a restaurant's catalogue (menus + items).
 *
 * Role alone is not enough: a `restaurant`-role operator may only change the
 * restaurant their token owns. Ownership is the gateway-injected `x-restaurant-id`
 * (from the Keycloak `restaurant_id` claim) matching the `:restaurantId` in the
 * route. Admins may manage any restaurant (operational override).
 *
 * Reads (browsing menus) stay public — this guards writes only.
 */
export function assertOwnsRestaurant(
  roles: readonly string[],
  ownRestaurantId: string | null,
  targetRestaurantId: string,
): void {
  if (roles.includes('admin')) return;
  if (
    roles.includes('restaurant') &&
    ownRestaurantId !== null &&
    ownRestaurantId === targetRestaurantId
  ) {
    return;
  }
  throw new ForbiddenException('Bạn chỉ được quản lý nhà hàng mình sở hữu.');
}
