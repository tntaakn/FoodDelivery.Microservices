import { Controller, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserEmail } from '../../../common/identity/current-user-email.decorator';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { UserProfileView } from '../profile.view';
import { GetMyProfileQuery } from './get-my-profile.query';

@Controller('users/me')
export class GetMyProfileController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  getMe(
    @CurrentUserId() userId: string,
    @CurrentUserEmail() email: string | undefined,
    @CurrentUserRoles() roles: string[],
  ): Promise<UserProfileView> {
    return this.queryBus.execute(new GetMyProfileQuery(userId, email, roles));
  }
}
