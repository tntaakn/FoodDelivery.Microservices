import { Controller, Get, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { ChatMessageView } from '../chat.view';
import { GetMessagesQuery } from './get-messages.query';

@Controller('chats')
export class GetMessagesController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('conversations/:conversationId/messages')
  async list(
    @Param('conversationId') conversationId: string,
    @CurrentUserId() userId: string,
    @CurrentUserRoles() roles: string[],
    @CurrentRestaurantId() restaurantId: string | null,
  ): Promise<ChatMessageView[]> {
    return this.queryBus.execute(
      new GetMessagesQuery(conversationId, userId, roles, restaurantId),
    );
  }
}
