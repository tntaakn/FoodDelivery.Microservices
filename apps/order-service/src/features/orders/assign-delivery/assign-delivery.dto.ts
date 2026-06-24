import { IsOptional, IsString, MaxLength } from 'class-validator';

/** HTTP body for PATCH /api/v1/orders/:id/assignment. */
export class AssignDeliveryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  shipperName?: string;
}
