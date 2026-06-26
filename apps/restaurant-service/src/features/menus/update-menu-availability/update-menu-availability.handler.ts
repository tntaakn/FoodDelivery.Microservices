import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { MenuItemRepository } from '../../../domain/menu-item/menu-item.repository';
import { MenuRepository } from '../../../domain/menu/menu.repository';
import { RestaurantOutboxFactory } from '../../../infrastructure/messaging/restaurant-outbox.factory';
import { UpdateMenuAvailabilityCommand } from './update-menu-availability.command';

@CommandHandler(UpdateMenuAvailabilityCommand)
export class UpdateMenuAvailabilityHandler
  implements ICommandHandler<UpdateMenuAvailabilityCommand, void>
{
  constructor(
    private readonly menus: MenuRepository,
    private readonly menuItems: MenuItemRepository,
    private readonly outbox: RestaurantOutboxFactory,
  ) {}

  async execute(command: UpdateMenuAvailabilityCommand): Promise<void> {
    const item = await this.menuItems.findById(command.menuItemId);
    if (!item || item.menuId !== command.menuId) {
      throw new NotFoundException(
        `Menu item '${command.menuItemId}' was not found in menu '${command.menuId}'.`,
      );
    }
    const menu = await this.menus.findById(command.menuId);
    if (!menu || menu.restaurantId !== command.restaurantId) {
      throw new NotFoundException(
        `Menu '${command.menuId}' was not found in restaurant '${command.restaurantId}'.`,
      );
    }

    if (command.isAvailable) item.markAvailable();
    else item.markUnavailable();

    // Price is unchanged here, so old == new; the meaningful delta is availability.
    await this.menuItems.save(item, [
      this.outbox.menuItemUpdated({
        restaurantId: command.restaurantId,
        menuItemId: item.id,
        oldUnitMinor: item.priceMinor,
        newUnitMinor: item.priceMinor,
        isAvailable: item.isAvailable,
      }),
    ]);
  }
}
