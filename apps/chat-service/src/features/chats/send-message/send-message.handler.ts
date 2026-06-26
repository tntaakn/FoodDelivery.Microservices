import {
  ChatConversationStatus,
} from '@food-delivery/shared-types';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { canAccessConversation, senderRoleFor } from '../chat-access';
import { type ChatMessageView, messageSelect, toMessageView } from '../chat.view';
import { SendMessageCommand } from './send-message.command';

@CommandHandler(SendMessageCommand)
export class SendMessageHandler
  implements ICommandHandler<SendMessageCommand, ChatMessageView>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: SendMessageCommand): Promise<ChatMessageView> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: command.conversationId },
      select: {
        kind: true,
        status: true,
        customerId: true,
        restaurantId: true,
        shipperId: true,
      },
    });

    if (!conversation) {
      throw new NotFoundException(`Không tìm thấy hội thoại '${command.conversationId}'.`);
    }
    if (conversation.status === ChatConversationStatus.CLOSED) {
      throw new ConflictException('Hội thoại đã đóng vì đơn hàng đã kết thúc.');
    }
    const actor = {
      userId: command.userId,
      roles: command.roles,
      restaurantId: command.restaurantId,
    };
    if (!canAccessConversation(conversation, actor)) {
      throw new ForbiddenException('Bạn không có quyền gửi tin nhắn trong hội thoại này.');
    }

    const senderRole = senderRoleFor(conversation, actor);
    if (!senderRole) {
      throw new ForbiddenException('Không xác định được vai trò người gửi trong hội thoại.');
    }

    const body = command.dto.body.trim();
    if (body.length === 0) {
      throw new BadRequestException('Nội dung tin nhắn không được để trống.');
    }

    const senderName = command.dto.senderName?.trim() || null;
    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.chatMessage.create({
        data: {
          conversationId: command.conversationId,
          senderId: command.userId,
          senderRole,
          senderName,
          body,
        },
        select: messageSelect,
      });
      await tx.conversation.update({
        where: { id: command.conversationId },
        data: { updatedAt: new Date() },
      });
      return created;
    });

    return toMessageView(message);
  }
}
