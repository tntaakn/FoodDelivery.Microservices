import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { MenuItem } from '../../../domain/menu-item/menu-item.entity';
import { MenuItemRepository } from '../../../domain/menu-item/menu-item.repository';
import { MenuRepository } from '../../../domain/menu/menu.repository';
import { CreateMenuItemCommand } from './create-menu-item.command';

@CommandHandler(CreateMenuItemCommand)
export class CreateMenuItemHandler
  implements ICommandHandler<CreateMenuItemCommand, void>
{
  constructor(
    private readonly menus: MenuRepository,
    private readonly menuItems: MenuItemRepository,
  ) {}

  async execute(command: CreateMenuItemCommand): Promise<void> {
    // Enforce the URL hierarchy: the menu must exist AND belong to the
    // restaurant named in the path. Otherwise the resource doesn't exist at
    // this location → 404 (a mismatched parent must never silently succeed).
    const menu = await this.menus.findById(command.menuId);
    if (!menu || menu.restaurantId !== command.restaurantId) {
      throw new NotFoundException(
        `Menu '${command.menuId}' was not found in restaurant '${command.restaurantId}'.`,
      );
    }

    // Domain enforces the price/name invariants inside `create`.
    const item = MenuItem.create({
      id: command.id,
      menuId: command.menuId,
      name: command.name,
      description: command.description,
      priceMinor: command.priceMinor,
      isAvailable: command.isAvailable,
    });
    await this.menuItems.save(item);
  }
}
