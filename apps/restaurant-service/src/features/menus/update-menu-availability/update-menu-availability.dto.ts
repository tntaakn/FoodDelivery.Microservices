import { IsBoolean } from 'class-validator';

/** HTTP body for PATCH .../items/:itemId/availability. */
export class UpdateMenuAvailabilityDto {
  @IsBoolean()
  isAvailable!: boolean;
}
