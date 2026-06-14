import { IsInt, Min } from 'class-validator';

/** HTTP body for PATCH .../items/:itemId/price. */
export class UpdateMenuPriceDto {
  /** New price in integer minor units (VND). The domain re-validates this. */
  @IsInt()
  @Min(0)
  priceMinor!: number;
}
