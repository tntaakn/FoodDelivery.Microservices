import type { UpdateMyProfileDto } from './update-my-profile.dto';

export class UpdateMyProfileCommand {
  constructor(
    readonly userId: string,
    readonly email: string | undefined,
    readonly roles: readonly string[],
    readonly patch: UpdateMyProfileDto,
  ) {}
}
