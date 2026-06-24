import { Body, Controller, Param, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import { UpdateStatusCommand } from './update-status.command';
import { UpdateStatusDto } from './update-status.dto';
import type { UpdateStatusResult } from './update-status.handler';

@Controller('orders')
export class UpdateStatusController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch(':id/status')
  async updateStatus(
    @CurrentUserId() customerId: string,
    @CurrentUserRoles() roles: string[],
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
  ): Promise<UpdateStatusResult> {
    return this.commandBus.execute(
      new UpdateStatusCommand(id, customerId, roles, dto.status),
    );
  }
}
