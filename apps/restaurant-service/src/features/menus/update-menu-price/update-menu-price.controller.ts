import { Body, Controller, HttpCode, HttpStatus, Param, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { UpdateMenuPriceCommand } from './update-menu-price.command';
import { UpdateMenuPriceDto } from './update-menu-price.dto';

@Controller('restaurants/:restaurantId/menus/:menuId/items/:itemId')
export class UpdateMenuPriceController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch('price')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updatePrice(
    @Param('restaurantId') restaurantId: string,
    @Param('menuId') menuId: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateMenuPriceDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new UpdateMenuPriceCommand(restaurantId, menuId, itemId, dto.priceMinor),
    );
  }
}
