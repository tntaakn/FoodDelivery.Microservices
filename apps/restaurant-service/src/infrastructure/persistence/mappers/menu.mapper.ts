import type { Menu as MenuRow, Prisma } from '@prisma/client';
import { Menu } from '../../../domain/menu/menu.entity';

/** Data Mapper for the Menu aggregate. */
export class MenuMapper {
  static toDomain(row: MenuRow): Menu {
    return Menu.fromPersistence({
      id: row.id,
      restaurantId: row.restaurantId,
      name: row.name,
    });
  }

  static toPersistence(menu: Menu): Prisma.MenuUncheckedCreateInput {
    return {
      id: menu.id,
      restaurantId: menu.restaurantId,
      name: menu.name,
    };
  }
}
