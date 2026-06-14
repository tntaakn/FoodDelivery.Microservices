import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { CreateRestaurantController } from './create-restaurant/create-restaurant.controller';
import { CreateRestaurantHandler } from './create-restaurant/create-restaurant.handler';
import { GetRestaurantsController } from './get-restaurants/get-restaurants.controller';
import { GetRestaurantsHandler } from './get-restaurants/get-restaurants.handler';

@Module({
  imports: [CqrsModule, PersistenceModule],
  controllers: [CreateRestaurantController, GetRestaurantsController],
  providers: [CreateRestaurantHandler, GetRestaurantsHandler],
})
export class RestaurantsModule {}
