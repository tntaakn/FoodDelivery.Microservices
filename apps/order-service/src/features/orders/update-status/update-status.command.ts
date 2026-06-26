import type { OrderStatus } from '@food-delivery/shared-types';

export class UpdateStatusCommand {
  constructor(
    public readonly orderId: string,
    public readonly userId: string,
    public readonly roles: readonly string[],
    /** Trusted x-restaurant-id (restaurant-ownership), or null for non-restaurant users. */
    public readonly restaurantId: string | null,
    public readonly status: OrderStatus,
  ) {}
}
