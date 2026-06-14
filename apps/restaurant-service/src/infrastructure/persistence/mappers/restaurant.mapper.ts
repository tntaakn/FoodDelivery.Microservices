import type { Prisma, Restaurant as RestaurantRow } from '@prisma/client';
import { Restaurant } from '../../../domain/restaurant/restaurant.entity';

/**
 * Data Mapper for the Restaurant aggregate.
 *
 * `toDomain` rebuilds the rich entity from a raw Prisma row; `toPersistence`
 * tears the entity back down into the plain column shape Prisma writes. This is
 * the seam that lets the application layer work with behaviour-rich entities
 * while Postgres only ever sees flat data.
 */
export class RestaurantMapper {
  static toDomain(row: RestaurantRow): Restaurant {
    return Restaurant.fromPersistence({
      id: row.id,
      name: row.name,
      address: row.address,
      phone: row.phone,
      isActive: row.isActive,
    });
  }

  /** Columns the entity owns — `createdAt`/`updatedAt` are managed by Prisma. */
  static toPersistence(
    restaurant: Restaurant,
  ): Prisma.RestaurantUncheckedCreateInput {
    return {
      id: restaurant.id,
      name: restaurant.name,
      address: restaurant.address,
      phone: restaurant.phone,
      isActive: restaurant.isActive,
    };
  }
}
