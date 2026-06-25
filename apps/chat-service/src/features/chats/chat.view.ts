import {
  ChatConversationKind,
  ChatConversationStatus,
  ChatParticipantRole,
  type ChatConversationKind as ChatConversationKindValue,
  type ChatConversationStatus as ChatConversationStatusValue,
  type ChatParticipantRole as ChatParticipantRoleValue,
} from '@food-delivery/shared-types';
import { Prisma } from '@prisma/client';

export interface ChatMessageView {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: ChatParticipantRoleValue;
  senderName: string | null;
  body: string;
  createdAt: Date;
}

export interface ConversationView {
  id: string;
  orderId: string;
  kind: ChatConversationKindValue;
  status: ChatConversationStatusValue;
  customerId: string | null;
  restaurantId: string | null;
  shipperId: string | null;
  closedAt: Date | null;
  messageCount: number;
  lastMessage: ChatMessageView | null;
  createdAt: Date;
  updatedAt: Date;
}

export const conversationListSelect = {
  id: true,
  orderId: true,
  kind: true,
  status: true,
  customerId: true,
  restaurantId: true,
  shipperId: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { messages: true } },
  messages: {
    select: {
      id: true,
      conversationId: true,
      senderId: true,
      senderRole: true,
      senderName: true,
      body: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.ConversationSelect;

export const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  senderRole: true,
  senderName: true,
  body: true,
  createdAt: true,
} satisfies Prisma.ChatMessageSelect;

type ConversationListRow = Prisma.ConversationGetPayload<{
  select: typeof conversationListSelect;
}>;

type MessageRow = Prisma.ChatMessageGetPayload<{ select: typeof messageSelect }>;

export function toConversationView(row: ConversationListRow): ConversationView {
  return {
    id: row.id,
    orderId: row.orderId,
    kind: toConversationKind(row.kind),
    status: toConversationStatus(row.status),
    customerId: row.customerId,
    restaurantId: row.restaurantId,
    shipperId: row.shipperId,
    closedAt: row.closedAt,
    messageCount: row._count.messages,
    lastMessage: row.messages[0] ? toMessageView(row.messages[0]) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toMessageView(row: MessageRow): ChatMessageView {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    senderRole: toParticipantRole(row.senderRole),
    senderName: row.senderName,
    body: row.body,
    createdAt: row.createdAt,
  };
}

function toConversationKind(kind: string): ChatConversationKindValue {
  if (
    kind === ChatConversationKind.SHIPPER_CUSTOMER ||
    kind === ChatConversationKind.SHIPPER_RESTAURANT
  ) {
    return kind;
  }
  throw new Error(`Unknown conversation kind '${kind}'.`);
}

function toParticipantRole(role: string): ChatParticipantRoleValue {
  if (
    role === ChatParticipantRole.CUSTOMER ||
    role === ChatParticipantRole.RESTAURANT ||
    role === ChatParticipantRole.SHIPPER
  ) {
    return role;
  }
  throw new Error(`Unknown chat participant role '${role}'.`);
}

function toConversationStatus(status: string): ChatConversationStatusValue {
  if (
    status === ChatConversationStatus.OPEN ||
    status === ChatConversationStatus.CLOSED
  ) {
    return status;
  }
  throw new Error(`Unknown conversation status '${status}'.`);
}
