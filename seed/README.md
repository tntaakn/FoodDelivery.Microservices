# Load-test seed (Phase 2)

Seeds ~1000 rows per database, tied to the load-test VU identities
(`lt-cust-00001 .. lt-cust-00500`), so every VU starts with real order history
and the browse surface is large. This is the dataset the k6 harness (Phase 3/4)
runs against. See `PLAN.md` Phase 2 and `CONTEXT.md > Observability And Load Testing`.

## What it creates

| Database | Rows | Notes |
| --- | --- | --- |
| `restaurant_db` | ~150 restaurants / ~990 menu items | Generated catalog, names prefixed `[LT]`. The 4 demo restaurants are untouched. |
| `order_db` | ~1200 orders / ~3000 order items | `customerId = lt-cust-NNNNN`, mixed statuses; first 20 customers have 21–50 orders (pagination surface). |
| `chat_db` | ~1600 conversations / ~4000 messages | Two per assigned order (SHIPPER_CUSTOMER + SHIPPER_RESTAURANT), CLOSED for COMPLETED/CANCELLED. |
| `user_profile_db` | 500 profiles / ~1200 snapshots | One snapshot per order, mirroring the `order_db` row exactly. |

## Design

The four databases are separate and are seeded by separate per-service scripts
(`apps/<svc>/prisma/seed-loadtest.js`) running **inside each service container**,
so each uses its own generated `@prisma/client` and the host-shared client is
never clobbered (the documented host-Prisma fragility).

Cross-database consistency — the same `orderId` / `customerId` / `restaurantId` /
`menuItemId` appearing in every database — is achieved purely by
**deterministic generation** in `packages/loadtest-seed/src/dataset.js`:

- IDs are RFC-4122 UUIDv5 hashes of stable names (so they also pass cart-service's
  `@IsUUID()` when a VU adds a seeded item to cart).
- Every "random" choice is a seeded PRNG keyed by a stable string.
- Timestamps are anchored to a fixed epoch (no `Date.now()`).

So each seeder independently regenerates the identical dataset and re-running is
idempotent. The generator lives under `packages/` purely so the existing
`COPY packages ./packages` in every service Dockerfile bakes it into each image;
the seeders `require` it by relative path, adding no dependency edge.

## Run

```bash
# 1) Bring the stack up with the seeders baked into the images (one-time rebuild):
docker compose up -d --build restaurant-service order-service \
  chat-service user-profile-service

# 2) Seed all four databases (idempotent, ~seconds):
pnpm db:seed:all
```

Each seeder deletes only its own load-test-scoped rows (by the `lt-` id prefixes)
before re-inserting, so the committed demo data is preserved.
