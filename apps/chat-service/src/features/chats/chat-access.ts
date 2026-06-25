import {
  ChatConversationKind,
  ChatParticipantRole,
  type ChatConversationKind as ChatConversationKindValue,
  type ChatParticipantRole as ChatParticipantRoleValue,
} from '@food-delivery/shared-types';

export type AppRole = 'admin' | 'customer' | 'restaurant' | 'shipper';

export interface ConversationAccessView {
  kind: ChatConversationKindValue | string;
  customerId: string | null;
  restaurantId: string | null;
  shipperId: string | null;
}

export function hasRole(roles: readonly string[], role: AppRole): boolean {
  return roles.includes(role);
}

export function canAccessConversation(
  conversation: ConversationAccessView,
  userId: string,
  roles: readonly string[],
): boolean {
  if (hasRole(roles, 'admin')) return true;
  if (hasRole(roles, 'customer') && conversation.customerId === userId) return true;
  if (hasRole(roles, 'shipper') && conversation.shipperId === userId) return true;

  // The project does not yet have a persisted restaurant ownership model. This
  // mirrors existing restaurant order-board authorization: role-gated, not
  // restaurant-owner scoped.
  return (
    hasRole(roles, 'restaurant') &&
    conversation.kind === ChatConversationKind.SHIPPER_RESTAURANT
  );
}

export function senderRoleFor(
  conversation: ConversationAccessView,
  userId: string,
  roles: readonly string[],
): ChatParticipantRoleValue | null {
  if (hasRole(roles, 'shipper') && conversation.shipperId === userId) {
    return ChatParticipantRole.SHIPPER;
  }
  if (hasRole(roles, 'customer') && conversation.customerId === userId) {
    return ChatParticipantRole.CUSTOMER;
  }
  if (
    hasRole(roles, 'restaurant') &&
    conversation.kind === ChatConversationKind.SHIPPER_RESTAURANT
  ) {
    return ChatParticipantRole.RESTAURANT;
  }
  return null;
}
