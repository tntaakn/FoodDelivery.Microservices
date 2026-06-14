import { Module } from '@nestjs/common';
import { MenuItemRepository } from '../../domain/menu-item/menu-item.repository';
import { MenuRepository } from '../../domain/menu/menu.repository';
import { RestaurantRepository } from '../../domain/restaurant/restaurant.repository';
import { PrismaMenuItemRepository } from './repositories/prisma-menu-item.repository';
import { PrismaMenuRepository } from './repositories/prisma-menu.repository';
import { PrismaRestaurantRepository } from './repositories/prisma-restaurant.repository';

/**
 * Binds each domain repository PORT (abstract class) to its Prisma adapter.
 * Command handlers depend on the abstract ports; this module decides the
 * concrete implementation — so the domain/application layers never see Prisma.
 */
@Module({
  providers: [
    { provide: RestaurantRepository, useClass: PrismaRestaurantRepository },
    { provide: MenuRepository, useClass: PrismaMenuRepository },
    { provide: MenuItemRepository, useClass: PrismaMenuItemRepository },
  ],
  exports: [RestaurantRepository, MenuRepository, MenuItemRepository],
})
export class PersistenceModule {}
