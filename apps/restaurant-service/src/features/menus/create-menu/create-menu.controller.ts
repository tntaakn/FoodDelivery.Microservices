import { randomUUID } from 'node:crypto';
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { assertOwnsRestaurant } from '../../../common/identity/assert-restaurant-ownership';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import { CreateMenuCommand } from './create-menu.command';
import { CreateMenuDto } from './create-menu.dto';

@Controller('restaurants/:restaurantId/menus')
export class CreateMenuController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUserRoles() roles: string[],
    @CurrentRestaurantId() ownRestaurantId: string | null,
    @Param('restaurantId') restaurantId: string,
    @Body() dto: CreateMenuDto,
  ): Promise<{ id: string }> {
    assertOwnsRestaurant(roles, ownRestaurantId, restaurantId);
    const id = randomUUID();
    await this.commandBus.execute(new CreateMenuCommand(id, restaurantId, dto.name));
    return { id };
  }
}
