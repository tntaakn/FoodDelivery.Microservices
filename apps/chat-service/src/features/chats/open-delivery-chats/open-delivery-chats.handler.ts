import {
  ChatConversationKind,
  ChatConversationStatus,
} from '@food-delivery/shared-types';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { OpenDeliveryChatsCommand } from './open-delivery-chats.command';

@CommandHandler(OpenDeliveryChatsCommand)
export class OpenDeliveryChatsHandler
  implements ICommandHandler<OpenDeliveryChatsCommand, void>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: OpenDeliveryChatsCommand): Promise<void> {
    const event = command.event;

    await this.prisma.$transaction([
      this.prisma.conversation.upsert({
        where: {
          orderId_kind: {
            orderId: event.orderId,
            kind: ChatConversationKind.SHIPPER_CUSTOMER,
          },
        },
        create: {
          orderId: event.orderId,
          kind: ChatConversationKind.SHIPPER_CUSTOMER,
          status: ChatConversationStatus.OPEN,
          customerId: event.customerId,
          restaurantId: event.restaurantId,
          shipperId: event.shipperId,
        },
        update: {
          status: ChatConversationStatus.OPEN,
          customerId: event.customerId,
          restaurantId: event.restaurantId,
          shipperId: event.shipperId,
          closedAt: null,
        },
      }),
      this.prisma.conversation.upsert({
        where: {
          orderId_kind: {
            orderId: event.orderId,
            kind: ChatConversationKind.SHIPPER_RESTAURANT,
          },
        },
        create: {
          orderId: event.orderId,
          kind: ChatConversationKind.SHIPPER_RESTAURANT,
          status: ChatConversationStatus.OPEN,
          customerId: event.customerId,
          restaurantId: event.restaurantId,
          shipperId: event.shipperId,
        },
        update: {
          status: ChatConversationStatus.OPEN,
          customerId: event.customerId,
          restaurantId: event.restaurantId,
          shipperId: event.shipperId,
          closedAt: null,
        },
      }),
    ]);
  }
}
