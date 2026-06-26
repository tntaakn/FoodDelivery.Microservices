import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentRestaurantId } from '../../../common/identity/current-restaurant-id.decorator';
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
    @CurrentRestaurantId() ownRestaurantId: string | null,
    @Query('orderId') orderId?: string,
    @Query('restaurantId') restaurantId?: string,
  ): Promise<ConversationView[]> {
    const cleanOrderId = cleanQuery(orderId);

    // Restaurant ownership now comes from the TRUSTED x-restaurant-id header, not
    // a client-supplied query param. A restaurant user without it cannot prove
    // ownership of any restaurant's conversations.
    let effectiveRestaurantId: string | undefined;
    if (hasRole(roles, 'admin')) {
      effectiveRestaurantId = cleanQuery(restaurantId);
    } else if (hasRole(roles, 'restaurant')) {
      if (!ownRestaurantId) {
        throw new ForbiddenException(
          'Tài khoản nhà hàng chưa gắn với nhà hàng nào (thiếu restaurant_id).',
        );
      }
      effectiveRestaurantId = ownRestaurantId;
    }

    return this.queryBus.execute(
      new ListConversationsQuery(userId, roles, cleanOrderId, effectiveRestaurantId),
    );
  }
}

function cleanQuery(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
