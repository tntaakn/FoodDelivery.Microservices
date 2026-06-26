import { Module } from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule } from '@nestjs/config';
import { MenusModule } from './features/menus/menus.module';
import { RestaurantsModule } from './features/restaurants/restaurants.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './infrastructure/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'restaurant-service' }),
    PrismaModule,
    RestaurantsModule,
    MenusModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
