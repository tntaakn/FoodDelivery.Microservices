import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { OrdersModule } from './features/orders/orders.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './infrastructure/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'order-service' }),
    PrismaModule,
    OrdersModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
