import type { MenuItem as MenuItemRow, Prisma } from '@prisma/client';
import { MenuItem } from '../../../domain/menu-item/menu-item.entity';

/** Data Mapper for the MenuItem aggregate (the mentor's worked example). */
export class MenuItemMapper {
  static toDomain(row: MenuItemRow): MenuItem {
    return MenuItem.fromPersistence({
      id: row.id,
      menuId: row.menuId,
      name: row.name,
      description: row.description,
      priceMinor: row.priceMinor,
      isAvailable: row.isAvailable,
    });
  }

  static toPersistence(item: MenuItem): Prisma.MenuItemUncheckedCreateInput {
    return {
      id: item.id,
      menuId: item.menuId,
      name: item.name,
      description: item.description,
      priceMinor: item.priceMinor,
      isAvailable: item.isAvailable,
    };
  }
}
