import { Injectable } from '@nestjs/common';
import { MenuItem } from '../../../domain/menu-item/menu-item.entity';
import { MenuItemRepository } from '../../../domain/menu-item/menu-item.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { MenuItemMapper } from '../mappers/menu-item.mapper';

@Injectable()
export class PrismaMenuItemRepository extends MenuItemRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(item: MenuItem): Promise<void> {
    const data = MenuItemMapper.toPersistence(item);
    await this.prisma.menuItem.upsert({
      where: { id: item.id },
      create: data,
      update: data,
    });
  }

  async findById(id: string): Promise<MenuItem | null> {
    const row = await this.prisma.menuItem.findUnique({ where: { id } });
    return row ? MenuItemMapper.toDomain(row) : null;
  }
}
