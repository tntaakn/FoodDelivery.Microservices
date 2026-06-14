import { Controller, Get } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { GetRestaurantsQuery } from './get-restaurants.query';
import type { RestaurantListItem } from './get-restaurants.handler';

@Controller('restaurants')
export class GetRestaurantsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async list(): Promise<RestaurantListItem[]> {
    return this.queryBus.execute(new GetRestaurantsQuery());
  }
}
