import { Body, Controller, HttpCode, HttpStatus, Param, Patch } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { UpdateMenuAvailabilityCommand } from './update-menu-availability.command';
import { UpdateMenuAvailabilityDto } from './update-menu-availability.dto';

@Controller('restaurants/:restaurantId/menus/:menuId/items/:itemId')
export class UpdateMenuAvailabilityController {
  constructor(private readonly commandBus: CommandBus) {}

  @Patch('availability')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateAvailability(
    @Param('restaurantId') restaurantId: string,
    @Param('menuId') menuId: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateMenuAvailabilityDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new UpdateMenuAvailabilityCommand(
        restaurantId,
        menuId,
        itemId,
        dto.isAvailable,
      ),
    );
  }
}
