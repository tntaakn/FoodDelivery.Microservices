import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module';
import { GetMyOrdersController } from './get-my-orders/get-my-orders.controller';
import { GetMyOrdersHandler } from './get-my-orders/get-my-orders.handler';
import { GetMyProfileController } from './get-my-profile/get-my-profile.controller';
import { GetMyProfileHandler } from './get-my-profile/get-my-profile.handler';
import { GetMyStatsController } from './get-my-stats/get-my-stats.controller';
import { GetMyStatsHandler } from './get-my-stats/get-my-stats.handler';
import { SyncOrderSnapshotController } from './sync-order-snapshot/sync-order-snapshot.controller';
import { SyncOrderSnapshotHandler } from './sync-order-snapshot/sync-order-snapshot.handler';
import { UpdateMyProfileController } from './update-my-profile/update-my-profile.controller';
import { UpdateMyProfileHandler } from './update-my-profile/update-my-profile.handler';

@Module({
  imports: [CqrsModule, PrismaModule, MessagingModule],
  controllers: [
    GetMyProfileController,
    UpdateMyProfileController,
    GetMyOrdersController,
    GetMyStatsController,
    SyncOrderSnapshotController,
  ],
  providers: [
    GetMyProfileHandler,
    UpdateMyProfileHandler,
    GetMyOrdersHandler,
    GetMyStatsHandler,
    SyncOrderSnapshotHandler,
  ],
})
export class ProfilesModule {}
