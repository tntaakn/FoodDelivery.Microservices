import { NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Menu } from '../../../domain/menu/menu.entity';
import { MenuRepository } from '../../../domain/menu/menu.repository';
import { RestaurantRepository } from '../../../domain/restaurant/restaurant.repository';
import { CreateMenuCommand } from './create-menu.command';

@CommandHandler(CreateMenuCommand)
export class CreateMenuHandler implements ICommandHandler<CreateMenuCommand, void> {
  constructor(
    private readonly restaurants: RestaurantRepository,
    private readonly menus: MenuRepository,
  ) {}

  async execute(command: CreateMenuCommand): Promise<void> {
    // Guard the cross-aggregate reference: a menu cannot exist without its
    // restaurant. Friendlier than letting the FK constraint surface a 409.
    const restaurantExists = await this.restaurants.existsById(command.restaurantId);
    if (!restaurantExists) {
      throw new NotFoundException(`Restaurant '${command.restaurantId}' was not found.`);
    }

    const menu = Menu.create({
      id: command.id,
      restaurantId: command.restaurantId,
      name: command.name,
    });
    await this.menus.save(menu);
  }
}
