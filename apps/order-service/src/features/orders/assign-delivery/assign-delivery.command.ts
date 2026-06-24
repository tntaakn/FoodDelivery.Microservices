export class AssignDeliveryCommand {
  constructor(
    public readonly orderId: string,
    public readonly shipperId: string,
    public readonly shipperName: string | undefined,
    public readonly roles: readonly string[],
  ) {}
}
