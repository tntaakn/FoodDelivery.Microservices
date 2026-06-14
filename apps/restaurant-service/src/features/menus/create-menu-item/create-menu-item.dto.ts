import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** HTTP body for POST /api/v1/restaurants/:restaurantId/menus/:menuId/items. */
export class CreateMenuItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  /** Price in integer minor units (VND). The domain re-validates this. */
  @IsInt()
  @Min(0)
  priceMinor!: number;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}
