export interface CreateVnpayPaymentInput {
  orderId: string;
  amountMinor: number;
  customerIp?: string;
}

export interface CreateVnpayPaymentResult {
  paymentUrl: string;
}

/** Port for the internal payment-service command used by order-service. */
export abstract class PaymentClient {
  abstract createVnpayPayment(
    input: CreateVnpayPaymentInput,
  ): Promise<CreateVnpayPaymentResult>;
}
