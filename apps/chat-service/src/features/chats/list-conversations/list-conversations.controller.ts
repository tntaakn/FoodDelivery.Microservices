import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import { hasRole } from '../chat-access';
import type { ConversationView } from '../chat.view';
import { ListConversationsQuery } from './list-conversations.query';

@Controller('chats')
export class ListConversationsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('conversations')
  async list(
    @CurrentUserId() userId: string,
    @CurrentUserRoles() roles: string[],
    @Query('orderId') orderId?: string,
    @Query('restaurantId') restaurantId?: string,
  ): Promise<ConversationView[]> {
    const cleanOrderId = cleanQuery(orderId);
    const cleanRestaurantId = cleanQuery(restaurantId);

    if (
      hasRole(roles, 'restaurant') &&
      !hasRole(roles, 'admin') &&
      !cleanRestaurantId
    ) {
      throw new BadRequestException('restaurantId là bắt buộc khi nhà hàng xem chat.');
    }

    return this.queryBus.execute(
      new ListConversationsQuery(userId, roles, cleanOrderId, cleanRestaurantId),
    );
  }
}

function cleanQuery(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
