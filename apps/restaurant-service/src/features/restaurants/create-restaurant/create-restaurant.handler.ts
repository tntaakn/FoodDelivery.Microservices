import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Restaurant } from '../../../domain/restaurant/restaurant.entity';
import { RestaurantRepository } from '../../../domain/restaurant/restaurant.repository';
import { CreateRestaurantCommand } from './create-restaurant.command';

/**
 * Command side (write): build the rich domain entity (invariants enforced in
 * `Restaurant.create`) and hand it to the repository, which maps it down to a
 * Prisma row. The handler never touches Prisma directly.
 */
@CommandHandler(CreateRestaurantCommand)
export class CreateRestaurantHandler
  implements ICommandHandler<CreateRestaurantCommand, void>
{
  constructor(private readonly restaurants: RestaurantRepository) {}

  async execute(command: CreateRestaurantCommand): Promise<void> {
    const restaurant = Restaurant.create({
      id: command.id,
      name: command.name,
      address: command.address,
      phone: command.phone,
    });
    await this.restaurants.save(restaurant);
  }
}
