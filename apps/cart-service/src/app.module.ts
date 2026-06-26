import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { CartModule } from './features/cart/cart.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'cart-service' }),
    CartModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
