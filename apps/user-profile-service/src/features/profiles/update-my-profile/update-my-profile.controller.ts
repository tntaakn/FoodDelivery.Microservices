import { Body, Controller, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserEmail } from '../../../common/identity/current-user-email.decorator';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { UserProfileView } from '../profile.view';
import { UpdateMyProfileCommand } from './update-my-profile.command';
import { UpdateMyProfileDto } from './update-my-profile.dto';

@Controller('users/me')
export class UpdateMyProfileController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch()
  updateMe(
    @CurrentUserId() userId: string,
    @CurrentUserEmail() email: string | undefined,
    @CurrentUserRoles() roles: string[],
    @Body() dto: UpdateMyProfileDto,
  ): Promise<UserProfileView> {
    return this.commandBus.execute(
      new UpdateMyProfileCommand(userId, email, roles, dto),
    );
  }
}
