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

/**
 * The identity acting on a conversation, from trusted gateway headers.
 * `restaurantId` is the Keycloak `restaurant_id` claim forwarded as
 * `x-restaurant-id` — the basis for restaurant resource-ownership.
 */
export interface ChatActor {
  userId: string;
  roles: readonly string[];
  restaurantId: string | null;
}

export function hasRole(roles: readonly string[], role: AppRole): boolean {
  return roles.includes(role);
}

/** A restaurant actor that actually OWNS this conversation's restaurant. */
function isOwningRestaurant(
  conversation: ConversationAccessView,
  actor: ChatActor,
): boolean {
  return (
    hasRole(actor.roles, 'restaurant') &&
    conversation.kind === ChatConversationKind.SHIPPER_RESTAURANT &&
    actor.restaurantId !== null &&
    conversation.restaurantId === actor.restaurantId
  );
}

/**
 * Resource-ownership check for a conversation. Restaurant access is now scoped to
 * the OWNING restaurant (trusted `x-restaurant-id` === conversation.restaurantId),
 * not merely role-gated — the loose authorization the report flagged.
 */
export function canAccessConversation(
  conversation: ConversationAccessView,
  actor: ChatActor,
): boolean {
  if (hasRole(actor.roles, 'admin')) return true;
  if (
    hasRole(actor.roles, 'customer') &&
    conversation.kind === ChatConversationKind.SHIPPER_CUSTOMER &&
    conversation.customerId === actor.userId
  ) {
    return true;
  }
  if (hasRole(actor.roles, 'shipper') && conversation.shipperId === actor.userId) {
    return true;
  }
  return isOwningRestaurant(conversation, actor);
}

export function senderRoleFor(
  conversation: ConversationAccessView,
  actor: ChatActor,
): ChatParticipantRoleValue | null {
  if (hasRole(actor.roles, 'shipper') && conversation.shipperId === actor.userId) {
    return ChatParticipantRole.SHIPPER;
  }
  if (
    hasRole(actor.roles, 'customer') &&
    conversation.kind === ChatConversationKind.SHIPPER_CUSTOMER &&
    conversation.customerId === actor.userId
  ) {
    return ChatParticipantRole.CUSTOMER;
  }
  if (isOwningRestaurant(conversation, actor)) {
    return ChatParticipantRole.RESTAURANT;
  }
  return null;
}
