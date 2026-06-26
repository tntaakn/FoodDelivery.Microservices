import { Body, Controller, HttpCode, HttpStatus, Param, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { assertOwnsRestaurant } from '../../../common/identity/assert-restaurant-ownership';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import { UpdateMenuPriceCommand } from './update-menu-price.command';
import { UpdateMenuPriceDto } from './update-menu-price.dto';

@Controller('restaurants/:restaurantId/menus/:menuId/items/:itemId')
export class UpdateMenuPriceController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch('price')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updatePrice(
    @CurrentUserRoles() roles: string[],
    @CurrentRestaurantId() ownRestaurantId: string | null,
    @Param('restaurantId') restaurantId: string,
    @Param('menuId') menuId: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateMenuPriceDto,
  ): Promise<void> {
    assertOwnsRestaurant(roles, ownRestaurantId, restaurantId);
    await this.commandBus.execute(
      new UpdateMenuPriceCommand(restaurantId, menuId, itemId, dto.priceMinor),
    );
  }
}
