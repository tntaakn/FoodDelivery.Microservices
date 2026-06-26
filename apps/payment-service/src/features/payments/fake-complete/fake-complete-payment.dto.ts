import { IsInt, IsString, MaxLength, Min } from 'class-validator';

/**
 * Body for the TEST-ONLY fake-complete endpoint. `amountMinor` must equal the
 * order total — order-service rejects a payment.completed whose amount does not
 * match (see process-payment-completed.handler).
 */
export class FakeCompletePaymentDto {
  @IsString()
  @MaxLength(100)
  orderId!: string;

  @IsInt()
  @Min(1)
  amountMinor!: number;
}
