import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { GetMenusQuery } from './get-menus.query';

/** Read model: a menu with its items, shaped for the client. */
export interface MenuView {
  id: string;
  name: string;
  items: MenuItemView[];
}

export interface MenuItemView {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  isAvailable: boolean;
}

/**
 * Read path (Bước 3.5): NO domain, NO repository, NO mapper. Inject Prisma,
 * `select` exactly the columns the UI renders, and return them straight to the
 * client. A single query loads menus + their items via the relation select.
 */
@QueryHandler(GetMenusQuery)
export class GetMenusHandler implements IQueryHandler<GetMenusQuery, MenuView[]> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetMenusQuery): Promise<MenuView[]> {
    return this.prisma.menu.findMany({
      where: { restaurantId: query.restaurantId },
      select: {
        id: true,
        name: true,
        items: {
          select: {
            id: true,
            name: true,
            description: true,
            priceMinor: true,
            isAvailable: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}
