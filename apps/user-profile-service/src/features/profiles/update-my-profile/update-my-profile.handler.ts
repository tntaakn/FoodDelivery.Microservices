import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  buildUserOrderStats,
  toProfileView,
  type UserProfileView,
} from '../profile.view';
import { UpdateMyProfileCommand } from './update-my-profile.command';

@CommandHandler(UpdateMyProfileCommand)
export class UpdateMyProfileHandler
  implements ICommandHandler<UpdateMyProfileCommand, UserProfileView>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateMyProfileCommand): Promise<UserProfileView> {
    const now = new Date();
    const createData: Prisma.UserProfileCreateInput = {
      userId: command.userId,
      email: command.email ?? null,
      roles: [...command.roles],
      displayName: normalize(command.patch.displayName) ?? null,
      phone: normalize(command.patch.phone) ?? null,
      defaultAddress: normalize(command.patch.defaultAddress) ?? null,
      lastSeenAt: now,
    };
    const updateData: Prisma.UserProfileUpdateInput = {
      ...(command.email !== undefined ? { email: command.email } : {}),
      roles: { set: [...command.roles] },
      lastSeenAt: now,
    };

    if (Object.hasOwn(command.patch, 'displayName')) {
      updateData.displayName = normalize(command.patch.displayName);
    }
    if (Object.hasOwn(command.patch, 'phone')) {
      updateData.phone = normalize(command.patch.phone);
    }
    if (Object.hasOwn(command.patch, 'defaultAddress')) {
      updateData.defaultAddress = normalize(command.patch.defaultAddress);
    }

    const profile = await this.prisma.userProfile.upsert({
      where: { userId: command.userId },
      create: createData,
      update: updateData,
    });
    const stats = await buildUserOrderStats(this.prisma, command.userId);
    return toProfileView(profile, stats);
  }
}

function normalize(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
