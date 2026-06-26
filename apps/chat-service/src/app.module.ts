import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { ChatsModule } from './features/chats/chats.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './infrastructure/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'chat-service' }),
    PrismaModule,
    ChatsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
