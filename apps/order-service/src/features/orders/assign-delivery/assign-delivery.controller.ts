import { Body, Controller, Param, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { AdminOrderView } from '../order-board.view';
import { AssignDeliveryCommand } from './assign-delivery.command';
import { AssignDeliveryDto } from './assign-delivery.dto';

@Controller('orders')
export class AssignDeliveryController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch(':id/assignment')
  async assignDelivery(
    @CurrentUserId() shipperId: string,
    @CurrentUserRoles() roles: string[],
    @Param('id') id: string,
    @Body() dto: AssignDeliveryDto,
  ): Promise<AdminOrderView> {
    return this.commandBus.execute(
      new AssignDeliveryCommand(id, shipperId, dto.shipperName, roles),
    );
  }
}
