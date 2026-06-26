import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ChatConversationKind } from '@food-delivery/shared-types';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { hasRole } from '../chat-access';
import {
  type ConversationView,
  conversationListSelect,
  toConversationView,
} from '../chat.view';
import { ListConversationsQuery } from './list-conversations.query';

@QueryHandler(ListConversationsQuery)
export class ListConversationsHandler
  implements IQueryHandler<ListConversationsQuery, ConversationView[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: ListConversationsQuery): Promise<ConversationView[]> {
    const where: Prisma.ConversationWhereInput = {};
    if (query.orderId) where.orderId = query.orderId;
    if (query.restaurantId) where.restaurantId = query.restaurantId;

    if (!hasRole(query.roles, 'admin')) {
      const access: Prisma.ConversationWhereInput[] = [];
      if (hasRole(query.roles, 'customer')) {
        access.push({
          kind: ChatConversationKind.SHIPPER_CUSTOMER,
          customerId: query.userId,
        });
      }
      if (hasRole(query.roles, 'shipper')) access.push({ shipperId: query.userId });
      if (hasRole(query.roles, 'restaurant') && query.restaurantId) {
        access.push({
          kind: ChatConversationKind.SHIPPER_RESTAURANT,
          restaurantId: query.restaurantId,
        });
      }

      if (access.length === 0) return [];
      where.OR = access;
    }

    const rows = await this.prisma.conversation.findMany({
      where,
      select: conversationListSelect,
      orderBy: { updatedAt: 'desc' },
    });

    return rows.map(toConversationView);
  }
}
