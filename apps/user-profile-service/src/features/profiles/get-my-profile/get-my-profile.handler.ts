import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import {
  buildUserOrderStats,
  toProfileView,
  type UserProfileView,
} from '../profile.view';
import { GetMyProfileQuery } from './get-my-profile.query';

@QueryHandler(GetMyProfileQuery)
export class GetMyProfileHandler
  implements IQueryHandler<GetMyProfileQuery, UserProfileView>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetMyProfileQuery): Promise<UserProfileView> {
    const now = new Date();
    const profile = await this.prisma.userProfile.upsert({
      where: { userId: query.userId },
      create: {
        userId: query.userId,
        email: query.email ?? null,
        roles: [...query.roles],
        lastSeenAt: now,
      },
      update: {
        ...(query.email !== undefined ? { email: query.email } : {}),
        roles: { set: [...query.roles] },
        lastSeenAt: now,
      },
    });
    const stats = await buildUserOrderStats(this.prisma, query.userId);
    return toProfileView(profile, stats);
  }
}
