import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** HTTP request body for POST /api/v1/restaurants. */
export class CreateRestaurantDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;
}
