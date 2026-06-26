import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { MenuItemRepository } from '../../../domain/menu-item/menu-item.repository';
import { MenuRepository } from '../../../domain/menu/menu.repository';
import { RestaurantOutboxFactory } from '../../../infrastructure/messaging/restaurant-outbox.factory';
import { UpdateMenuPriceCommand } from './update-menu-price.command';

/**
 * The canonical DDD write loop: LOAD the aggregate, mutate it through a behaviour
 * method (`updatePrice`, which enforces the money invariant), then SAVE it back —
 * now together with a `menu.item.updated` outbox event so cart-service can
 * revalidate carts holding this item. The handler holds no business rules itself.
 */
@CommandHandler(UpdateMenuPriceCommand)
export class UpdateMenuPriceHandler
  implements ICommandHandler<UpdateMenuPriceCommand, void>
{
  constructor(
    private readonly menus: MenuRepository,
    private readonly menuItems: MenuItemRepository,
    private readonly outbox: RestaurantOutboxFactory,
  ) {}

  async execute(command: UpdateMenuPriceCommand): Promise<void> {
    const item = await this.menuItems.findById(command.menuItemId);
    // Enforce the full URL hierarchy: item → its menu → that menu's restaurant.
    // A mismatched parent in the path means the resource isn't here → 404.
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

    const oldUnitMinor = item.priceMinor;
    item.updatePrice(command.priceMinor);

    await this.menuItems.save(item, [
      this.outbox.menuItemUpdated({
        restaurantId: command.restaurantId,
        menuItemId: item.id,
        oldUnitMinor,
        newUnitMinor: item.priceMinor,
        isAvailable: item.isAvailable,
      }),
    ]);
  }
}
