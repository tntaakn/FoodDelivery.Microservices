import { Restaurant } from './restaurant.entity';

/**
 * Port for persisting the Restaurant aggregate. Declared in the domain layer as
 * an abstract class so it doubles as a NestJS DI token (no framework import
 * needed). The Prisma-backed implementation lives in the infrastructure layer.
 */
export abstract class RestaurantRepository {
  abstract save(restaurant: Restaurant): Promise<void>;
  abstract findById(id: string): Promise<Restaurant | null>;
  abstract existsById(id: string): Promise<boolean>;
}
