// Load-test catalog seeder (Phase 2) — restaurant_db.
//
// Writes the ~150 generated restaurants / ~1000 menu items that form the browse
// surface for the load test. This is SEPARATE from prisma/seed.js (the 4 fixed
// demo restaurants that run on every boot) so a normal `docker compose up` still
// shows only the demo restaurants; the load-test catalog is opt-in via
// `pnpm db:seed:all`. Run INSIDE the restaurant-service container so it uses the
// service's own generated @prisma/client.
//
// Idempotent: deletes exactly the generated restaurants (by their deterministic
// ids, cascading menus + items) then re-inserts. The demo restaurants and any
// live-created restaurants are never touched.

const { PrismaClient } = require('@prisma/client');
const { buildRestaurants } = require('../../../packages/loadtest-seed/src/dataset.js');

const prisma = new PrismaClient();

async function chunked(rows, size, fn) {
  for (let i = 0; i < rows.length; i += size) {
    await fn(rows.slice(i, i + size));
  }
}

async function main() {
  const restaurants = buildRestaurants();
  const ids = restaurants.map((r) => r.id);

  // Idempotent reset of just the generated catalog (cascades menus + items).
  await prisma.restaurant.deleteMany({ where: { id: { in: ids } } });

  await chunked(
    restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      phone: r.phone,
      isActive: true,
    })),
    500,
    (batch) => prisma.restaurant.createMany({ data: batch, skipDuplicates: true }),
  );

  await chunked(
    restaurants.map((r) => ({ id: r.menu.id, restaurantId: r.id, name: r.menu.name })),
    500,
    (batch) => prisma.menu.createMany({ data: batch, skipDuplicates: true }),
  );

  const items = restaurants.flatMap((r) =>
    r.items.map((it) => ({
      id: it.id,
      menuId: r.menu.id,
      name: it.name,
      description: it.description,
      priceMinor: it.priceMinor,
      isAvailable: true,
    })),
  );
  await chunked(items, 1000, (batch) =>
    prisma.menuItem.createMany({ data: batch, skipDuplicates: true }),
  );

  console.log(
    `[loadtest seed] restaurant_db: ${restaurants.length} restaurants, ${items.length} menu items.`,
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
