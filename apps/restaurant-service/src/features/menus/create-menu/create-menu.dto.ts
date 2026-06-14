import { IsString, MaxLength, MinLength } from 'class-validator';

/** HTTP request body for POST /api/v1/restaurants/:restaurantId/menus. */
export class CreateMenuDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}
