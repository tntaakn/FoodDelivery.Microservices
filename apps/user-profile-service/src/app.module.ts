import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { ProfilesModule } from './features/profiles/profiles.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './infrastructure/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'user-profile-service' }),
    PrismaModule,
    ProfilesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
