import { randomUUID } from 'node:crypto';
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { assertOwnsRestaurant } from '../../../common/identity/assert-restaurant-ownership';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import { CreateMenuItemCommand } from './create-menu-item.command';
import { CreateMenuItemDto } from './create-menu-item.dto';

@Controller('restaurants/:restaurantId/menus/:menuId/items')
export class CreateMenuItemController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUserRoles() roles: string[],
    @CurrentRestaurantId() ownRestaurantId: string | null,
    @Param('restaurantId') restaurantId: string,
    @Param('menuId') menuId: string,
    @Body() dto: CreateMenuItemDto,
  ): Promise<{ id: string }> {
    assertOwnsRestaurant(roles, ownRestaurantId, restaurantId);
    const id = randomUUID();
    await this.commandBus.execute(
      new CreateMenuItemCommand(
        id,
        restaurantId,
        menuId,
        dto.name,
        dto.description ?? null,
        dto.priceMinor,
        dto.isAvailable ?? true,
      ),
    );
    return { id };
  }
}
