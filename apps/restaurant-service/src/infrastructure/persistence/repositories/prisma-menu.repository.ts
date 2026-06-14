import { Injectable } from '@nestjs/common';
import { Menu } from '../../../domain/menu/menu.entity';
import { MenuRepository } from '../../../domain/menu/menu.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { MenuMapper } from '../mappers/menu.mapper';

@Injectable()
export class PrismaMenuRepository extends MenuRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(menu: Menu): Promise<void> {
    const data = MenuMapper.toPersistence(menu);
    await this.prisma.menu.upsert({
      where: { id: menu.id },
      create: data,
      update: data,
    });
  }

  async findById(id: string): Promise<Menu | null> {
    const row = await this.prisma.menu.findUnique({ where: { id } });
    return row ? MenuMapper.toDomain(row) : null;
  }
}
