// Load-test seeder (Phase 2) — user_profile_db.
//
// Writes the 500 VU profiles (lt-cust-NNNNN) and one UserOrderSnapshot per seeded
// order, mirroring the order_db rows exactly (same orderId/cartId/status/total/
// items/timestamps). This is what user-profile-service would have built from the
// order.created / order.status.changed events, so GET /users/me, /users/me/orders
// and /users/me/stats return real history for every VU.
//
// Run INSIDE the user-profile-service container. Idempotent: deletes the lt-cust-*
// profiles (cascading their snapshots) then re-inserts. Snapshots reference a
// profile via the customerId FK, so profiles are inserted first.

const { PrismaClient } = require('@prisma/client');
const {
  buildCustomers,
  buildOrders,
  buildSnapshot,
  CUSTOMER_PREFIX,
} = require('../../../packages/loadtest-seed/src/dataset.js');

const prisma = new PrismaClient();

async function chunked(rows, size, fn) {
  for (let i = 0; i < rows.length; i += size) {
    await fn(rows.slice(i, i + size));
  }
}

async function main() {
  const customers = buildCustomers();
  const snapshots = buildOrders().map(buildSnapshot);

  // Idempotent reset of just the load-test profiles (cascades snapshots).
  await prisma.userProfile.deleteMany({ where: { userId: { startsWith: CUSTOMER_PREFIX } } });

  await chunked(
    customers.map((c) => ({
      userId: c.userId,
      email: c.email,
      displayName: c.displayName,
      phone: c.phone,
      defaultAddress: c.defaultAddress,
      roles: c.roles,
      lastSeenAt: null,
    })),
    1000,
    (batch) => prisma.userProfile.createMany({ data: batch, skipDuplicates: true }),
  );

  await chunked(
    snapshots.map((s) => ({
      orderId: s.orderId,
      cartId: s.cartId,
      customerId: s.customerId,
      restaurantId: s.restaurantId,
      status: s.status,
      paymentMethod: s.paymentMethod,
      totalMinor: s.totalMinor,
      itemCount: s.itemCount,
      items: s.items,
      deliveryAddress: s.deliveryAddress,
      orderedAt: s.orderedAt,
      completedAt: s.completedAt,
      cancelledAt: s.cancelledAt,
      lastEventAt: s.lastEventAt,
    })),
    1000,
    (batch) => prisma.userOrderSnapshot.createMany({ data: batch, skipDuplicates: true }),
  );

  console.log(
    `[loadtest seed] user_profile_db: ${customers.length} profiles, ${snapshots.length} order snapshots.`,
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
