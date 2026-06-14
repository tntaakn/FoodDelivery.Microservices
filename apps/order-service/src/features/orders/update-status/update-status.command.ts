import type { OrderStatus } from '@food-delivery/shared-types';

export class UpdateStatusCommand {
  constructor(
    public readonly orderId: string,
    public readonly customerId: string,
    public readonly status: OrderStatus,
  ) {}
}
