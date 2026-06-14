import { IsString, MaxLength, MinLength } from 'class-validator';

/** HTTP body for POST /api/v1/cart/checkout. */
export class CheckoutCartDto {
  /** Where the order should be delivered (carried on the CartCheckoutEvent). */
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  deliveryAddress!: string;
}
