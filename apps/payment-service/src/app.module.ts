import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { PaymentsModule } from './features/payments/payments.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'payment-service' }),
    PaymentsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
