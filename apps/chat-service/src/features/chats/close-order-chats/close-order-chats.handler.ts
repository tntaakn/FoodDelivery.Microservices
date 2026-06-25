import { ChatConversationStatus } from '@food-delivery/shared-types';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { CloseOrderChatsCommand } from './close-order-chats.command';

@CommandHandler(CloseOrderChatsCommand)
export class CloseOrderChatsHandler
  implements ICommandHandler<CloseOrderChatsCommand, void>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: CloseOrderChatsCommand): Promise<void> {
    await this.prisma.conversation.updateMany({
      where: { orderId: command.event.orderId, status: ChatConversationStatus.OPEN },
      data: {
        status: ChatConversationStatus.CLOSED,
        closedAt: new Date(command.event.occurredAt),
      },
    });
  }
}
