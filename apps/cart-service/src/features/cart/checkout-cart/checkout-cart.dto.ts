import { PaymentMethod } from '@food-delivery/shared-types';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** HTTP body for POST /api/v1/cart/checkout. */
export class CheckoutCartDto {
  /** Where the order should be delivered (carried on the CartCheckoutEvent). */
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  deliveryAddress!: string;

  /** Payment method chosen by the customer. Defaults to COD for old clients. */
  @IsOptional()
  @IsIn(Object.values(PaymentMethod))
  paymentMethod?: PaymentMethod;
}
