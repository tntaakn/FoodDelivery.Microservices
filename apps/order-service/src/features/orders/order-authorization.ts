import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Order } from '../../domain/order/order.entity';

/**
 * The identity making an order request, assembled from trusted gateway headers.
 * `restaurantId` is the Keycloak `restaurant_id` claim forwarded as
 * `x-restaurant-id` — the basis for restaurant resource-ownership.
 */
export interface OrderActor {
  userId: string;
  roles: readonly string[];
  restaurantId: string | null;
}

export function hasRole(actor: OrderActor, role: string): boolean {
  return actor.roles.includes(role);
}

/** A restaurant user that actually OWNS this order (token's restaurant === order's). */
export function isOwningRestaurant(order: Order, actor: OrderActor): boolean {
  return (
    hasRole(actor, 'restaurant') &&
    actor.restaurantId !== null &&
    actor.restaurantId === order.restaurantId
  );
}

/** The shipper assigned to this specific order. */
export function isAssignedShipper(order: Order, actor: OrderActor): boolean {
  return hasRole(actor, 'shipper') && order.isAssignedShipper(actor.userId);
}

/**
 * Resource-ownership gate for managing a SPECIFIC order — the replacement for the
 * old coarse "any restaurant/shipper role" check. An actor may manage an order
 * only when one of these holds:
 *  - admin (operational override),
 *  - the restaurant that owns the order,
 *  - the shipper assigned to the order,
 *  - the customer who placed the order.
 *
 * A non-owner customer gets 404 (we never disclose other customers' orders); a
 * role that doesn't own THIS order gets 403.
 */
export function assertCanManageOrder(order: Order, actor: OrderActor): void {
  if (hasRole(actor, 'admin')) return;
  if (isOwningRestaurant(order, actor)) return;
  if (isAssignedShipper(order, actor)) return;
  if (order.customerId === actor.userId) return;

  if (hasRole(actor, 'restaurant') || hasRole(actor, 'shipper')) {
    throw new ForbiddenException(
      'Bạn không có quyền cập nhật đơn hàng này (không sở hữu tài nguyên).',
    );
  }
  throw new NotFoundException(`Không tìm thấy đơn hàng '${order.id}'.`);
}

/** Only a shipper or admin may CLAIM an available order. */
export function assertCanAssignDelivery(actor: OrderActor): void {
  if (hasRole(actor, 'admin') || hasRole(actor, 'shipper')) return;
  throw new ForbiddenException('Chỉ tài xế hoặc admin mới được nhận đơn giao.');
}
