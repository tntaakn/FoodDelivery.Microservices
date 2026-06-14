import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { MAX_LINE_QUANTITY } from '../../../domain/cart/cart-item';

/**
 * HTTP body for POST /api/v1/cart/items.
 *
 * Note there is NO price/name here: those are resolved authoritatively from
 * restaurant-service (Bước 4.3). The client only says WHICH item and HOW MANY.
 * `customerId` is taken from the `x-user-id` header, never the body.
 */
export class AddItemToCartDto {
  @IsUUID()
  restaurantId!: string;

  @IsUUID()
  menuItemId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QUANTITY)
  quantity!: number;
}
