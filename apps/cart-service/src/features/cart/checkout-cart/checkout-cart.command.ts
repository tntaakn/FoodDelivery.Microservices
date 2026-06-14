/** Command: finalize the user's cart and emit a CartCheckoutEvent. */
export class CheckoutCartCommand {
  constructor(
    public readonly userId: string,
    public readonly deliveryAddress: string,
  ) {}
}
