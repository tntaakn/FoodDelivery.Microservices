import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { canAccessConversation } from '../chat-access';
import { type ChatMessageView, messageSelect, toMessageView } from '../chat.view';
import { GetMessagesQuery } from './get-messages.query';

const MESSAGE_LIMIT = 100;

@QueryHandler(GetMessagesQuery)
export class GetMessagesHandler
  implements IQueryHandler<GetMessagesQuery, ChatMessageView[]>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetMessagesQuery): Promise<ChatMessageView[]> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: query.conversationId },
      select: {
        kind: true,
        customerId: true,
        restaurantId: true,
        shipperId: true,
      },
    });

    if (!conversation) {
      throw new NotFoundException(`Không tìm thấy hội thoại '${query.conversationId}'.`);
    }
    const canAccess = canAccessConversation(conversation, {
      userId: query.userId,
      roles: query.roles,
      restaurantId: query.restaurantId,
    });
    if (!canAccess) {
      throw new ForbiddenException('Bạn không có quyền xem hội thoại này.');
    }

    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId: query.conversationId },
      select: messageSelect,
      orderBy: { createdAt: 'desc' },
      take: MESSAGE_LIMIT,
    });

    return rows.reverse().map(toMessageView);
  }
}
