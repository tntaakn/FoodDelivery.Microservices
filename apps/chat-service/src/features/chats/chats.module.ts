import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module';
import { CloseOrderChatsController } from './close-order-chats/close-order-chats.controller';
import { CloseOrderChatsHandler } from './close-order-chats/close-order-chats.handler';
import { GetMessagesController } from './get-messages/get-messages.controller';
import { GetMessagesHandler } from './get-messages/get-messages.handler';
import { ListConversationsController } from './list-conversations/list-conversations.controller';
import { ListConversationsHandler } from './list-conversations/list-conversations.handler';
import { OpenDeliveryChatsController } from './open-delivery-chats/open-delivery-chats.controller';
import { OpenDeliveryChatsHandler } from './open-delivery-chats/open-delivery-chats.handler';
import { SendMessageController } from './send-message/send-message.controller';
import { SendMessageHandler } from './send-message/send-message.handler';

@Module({
  imports: [CqrsModule, PrismaModule, MessagingModule],
  controllers: [
    ListConversationsController,
    GetMessagesController,
    SendMessageController,
    OpenDeliveryChatsController,
    CloseOrderChatsController,
  ],
  providers: [
    ListConversationsHandler,
    GetMessagesHandler,
    SendMessageHandler,
    OpenDeliveryChatsHandler,
    CloseOrderChatsHandler,
  ],
})
export class ChatsModule {}
