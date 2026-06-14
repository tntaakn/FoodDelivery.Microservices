import { OrderStatus } from '@food-delivery/shared-types';
import { IsEnum } from 'class-validator';

/** HTTP body for PATCH /api/v1/orders/:id/status. */
export class UpdateStatusDto {
  /**
   * Target status. `@IsEnum` rejects unknown values at the edge (400); the domain
   * state machine then enforces that the *transition* from the current status is
   * legal (409 on an illegal move).
   */
  @IsEnum(OrderStatus)
  status!: OrderStatus;
}
