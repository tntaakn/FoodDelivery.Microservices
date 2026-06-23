export class CreateVnpayPaymentCommand {
  constructor(
    public readonly orderId: string,
    public readonly amountMinor: number,
    public readonly customerIp?: string,
  ) {}
}
