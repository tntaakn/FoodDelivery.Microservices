import type { PaymentMethod } from '@food-delivery/shared-types';

/** Command: finalize the user's cart and emit a CartCheckoutEvent. */
export class CheckoutCartCommand {
  constructor(
    public readonly userId: string,
    public readonly deliveryAddress: string,
    public readonly paymentMethod: PaymentMethod,
    public readonly customerIp?: string,
  ) {}
}
