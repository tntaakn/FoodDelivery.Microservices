// Load-test seeder (Phase 2) — chat_db.
//
// For every seeded order that has an assigned shipper, writes the two lifecycle
// conversations (SHIPPER_CUSTOMER + SHIPPER_RESTAURANT) plus a few messages each,
// mirroring delivery.assigned (opens both) and order.closed (CLOSED + closedAt for
// COMPLETED/CANCELLED orders). The orders are regenerated deterministically from
// the shared dataset, so the orderId/customerId/restaurantId/shipperId match
// order_db exactly without any cross-container coordination.
//
// Run INSIDE the chat-service container. Idempotent: deletes conversations whose
// shipperId is in the lt-ship-* pool (cascading messages) then re-inserts.

const { PrismaClient } = require('@prisma/client');
const {
  buildOrders,
  buildConversations,
  SHIPPER_PREFIX,
} = require('../../../packages/loadtest-seed/src/dataset.js');

const prisma = new PrismaClient();

async function chunked(rows, size, fn) {
  for (let i = 0; i < rows.length; i += size) {
    await fn(rows.slice(i, i + size));
  }
}

async function main() {
  const conversations = buildConversations(buildOrders());

  // Idempotent reset of just the load-test conversations (cascades messages).
  await prisma.conversation.deleteMany({ where: { shipperId: { startsWith: SHIPPER_PREFIX } } });

  await chunked(
    conversations.map((c) => ({
      id: c.id,
      orderId: c.orderId,
      kind: c.kind,
      status: c.status,
      customerId: c.customerId,
      restaurantId: c.restaurantId,
      shipperId: c.shipperId,
      closedAt: c.closedAt,
      createdAt: c.createdAt,
    })),
    1000,
    (batch) => prisma.conversation.createMany({ data: batch, skipDuplicates: true }),
  );

  const messages = conversations.flatMap((c) =>
    c.messages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderRole: m.senderRole,
      senderName: m.senderName,
      body: m.body,
      createdAt: m.createdAt,
    })),
  );
  await chunked(messages, 1000, (batch) =>
    prisma.chatMessage.createMany({ data: batch, skipDuplicates: true }),
  );

  console.log(
    `[loadtest seed] chat_db: ${conversations.length} conversations, ${messages.length} messages.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
