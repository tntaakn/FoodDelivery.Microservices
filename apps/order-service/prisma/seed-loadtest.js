// Load-test seeder (Phase 2) — order_db.
//
// Writes ~1200 historical orders (+ their order items) tied to the VU identities
// (lt-cust-NNNNN). Status is mixed and drives shipper assignment + handoff
// timestamps, mirroring the real order lifecycle (see packages/loadtest-seed).
// Orders are inserted directly in their final state — no ProcessedEvent/Outbox
// rows, because no events were emitted; the matching user_profile snapshots and
// chat conversations are seeded directly too, for cross-DB consistency.
//
// Run INSIDE the order-service container so it uses the service's own generated
// @prisma/client. Idempotent: deletes exactly the lt-cust-* orders (cascading
// order items) then re-inserts; real demo orders are never touched.

const { PrismaClient } = require('@prisma/client');
const { buildOrders, CUSTOMER_PREFIX } = require('../../../packages/loadtest-seed/src/dataset.js');

const prisma = new PrismaClient();

async function chunked(rows, size, fn) {
  for (let i = 0; i < rows.length; i += size) {
    await fn(rows.slice(i, i + size));
  }
}

async function main() {
  const orders = buildOrders();

  // Idempotent reset of just the load-test orders (cascades order items).
  await prisma.order.deleteMany({ where: { customerId: { startsWith: CUSTOMER_PREFIX } } });

  await chunked(
    orders.map((o) => ({
      id: o.id,
      cartId: o.cartId,
      customerId: o.customerId,
      restaurantId: o.restaurantId,
      assignedShipperId: o.assignedShipperId,
      assignedShipperName: o.assignedShipperName,
      restaurantHandoffConfirmedAt: o.restaurantHandoffConfirmedAt,
      shipperPickupConfirmedAt: o.shipperPickupConfirmedAt,
      deliveryAddress: o.deliveryAddress,
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentUrl: o.paymentUrl,
      totalMinor: o.totalMinor,
      version: o.version,
      createdAt: o.orderedAt,
    })),
    500,
    (batch) => prisma.order.createMany({ data: batch, skipDuplicates: true }),
  );

  const items = orders.flatMap((o) =>
    o.items.map((it) => ({
      id: it.id,
      orderId: o.id,
      menuItemId: it.menuItemId,
      name: it.name,
      unitMinor: it.unitMinor,
      quantity: it.quantity,
    })),
  );
  await chunked(items, 1000, (batch) =>
    prisma.orderItem.createMany({ data: batch, skipDuplicates: true }),
  );

  console.log(`[loadtest seed] order_db: ${orders.length} orders, ${items.length} order items.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
