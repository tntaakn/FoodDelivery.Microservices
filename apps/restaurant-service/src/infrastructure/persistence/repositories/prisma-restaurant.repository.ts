import { Injectable } from '@nestjs/common';
import { Restaurant } from '../../../domain/restaurant/restaurant.entity';
import { RestaurantRepository } from '../../../domain/restaurant/restaurant.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { RestaurantMapper } from '../mappers/restaurant.mapper';

@Injectable()
export class PrismaRestaurantRepository extends RestaurantRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(restaurant: Restaurant): Promise<void> {
    const data = RestaurantMapper.toPersistence(restaurant);
    // Upsert keyed on id ⇒ `save` is create-or-update and retry-safe.
    await this.prisma.restaurant.upsert({
      where: { id: restaurant.id },
      create: data,
      update: data,
    });
  }

  async findById(id: string): Promise<Restaurant | null> {
    const row = await this.prisma.restaurant.findUnique({ where: { id } });
    return row ? RestaurantMapper.toDomain(row) : null;
  }

  async existsById(id: string): Promise<boolean> {
    const found = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true },
    });
    return found !== null;
  }
}
