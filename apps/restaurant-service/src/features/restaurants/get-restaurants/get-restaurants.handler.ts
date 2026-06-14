import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { GetRestaurantsQuery } from './get-restaurants.query';

/** Read-model row returned to the client (NOT a domain entity). */
export interface RestaurantListItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

/**
 * Query side (read) — deliberately BYPASSES the domain + repository layers.
 * Mapping rows → entities → DTOs would be pure overhead on a read path, so we
 * inject Prisma directly and `select` only the columns the client needs.
 */
@QueryHandler(GetRestaurantsQuery)
export class GetRestaurantsHandler
  implements IQueryHandler<GetRestaurantsQuery, RestaurantListItem[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(): Promise<RestaurantListItem[]> {
    return this.prisma.restaurant.findMany({
      select: { id: true, name: true, address: true, phone: true, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
