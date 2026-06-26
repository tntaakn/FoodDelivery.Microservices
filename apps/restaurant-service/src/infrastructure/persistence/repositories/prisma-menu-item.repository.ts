import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { OutboxMessageInput } from '@food-delivery/shared-messaging';
import { MenuItem } from '../../../domain/menu-item/menu-item.entity';
import { MenuItemRepository } from '../../../domain/menu-item/menu-item.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { MenuItemMapper } from '../mappers/menu-item.mapper';

@Injectable()
export class PrismaMenuItemRepository extends MenuItemRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(item: MenuItem, outbox: OutboxMessageInput[] = []): Promise<void> {
    const data = MenuItemMapper.toPersistence(item);

    if (outbox.length === 0) {
      await this.prisma.menuItem.upsert({
        where: { id: item.id },
        create: data,
        update: data,
      });
      return;
    }

    // Transactional outbox: the item change and its integration event commit
    // together, or not at all.
    await this.prisma.$transaction(async (tx) => {
      await tx.menuItem.upsert({ where: { id: item.id }, create: data, update: data });
      await tx.outboxMessage.createMany({
        data: outbox.map((message) => ({
          eventId: message.eventId,
          eventName: message.eventName,
          queue: message.queue,
          payload: message.payload as Prisma.InputJsonValue,
        })),
      });
    });
  }

  async findById(id: string): Promise<MenuItem | null> {
    const row = await this.prisma.menuItem.findUnique({ where: { id } });
    return row ? MenuItemMapper.toDomain(row) : null;
  }
}
