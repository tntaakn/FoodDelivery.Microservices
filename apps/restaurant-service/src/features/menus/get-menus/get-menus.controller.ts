import { Controller, Get, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { GetMenusQuery } from './get-menus.query';
import type { MenuView } from './get-menus.handler';

@Controller('restaurants/:restaurantId/menus')
export class GetMenusController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async getMenus(@Param('restaurantId') restaurantId: string): Promise<MenuView[]> {
    return this.queryBus.execute(new GetMenusQuery(restaurantId));
  }
}
