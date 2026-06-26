#!/usr/bin/env bash
# =============================================================================
# Load-test data seeder (Phase 2) — one command to seed all four databases.
#
# Runs each per-service seeder INSIDE its own running container, so every script
# uses that service's own generated @prisma/client. This sidesteps the documented
# host-side `prisma generate` clobbering entirely (see CONTEXT.md "Known Gaps").
#
# Cross-DB consistency is guaranteed by packages/loadtest-seed (deterministic ids),
# not by sharing runtime state between these processes. Each seeder is idempotent,
# so re-running this script reproduces the identical dataset and never touches the
# committed demo data.
#
# Prerequisite: the backend stack is up and the four service images already contain
# these seed scripts (rebuild them once after pulling Phase 2):
#   docker compose up -d --build restaurant-service order-service \
#     chat-service user-profile-service
#
# Usage (from repo root):  pnpm db:seed:all   (or: bash seed/seed-all.sh)
# =============================================================================
set -euo pipefail

# Seed in dependency order: catalog first (the browse surface), then orders, then
# the order-derived chat + profile read models. Each must be a running container.
SEEDERS=(
  "restaurant-service"
  "order-service"
  "chat-service"
  "user-profile-service"
)

echo "==> Seeding load-test data into all four databases (in-container)…"
for svc in "${SEEDERS[@]}"; do
  echo "--- $svc: prisma/seed-loadtest.js"
  docker compose exec -T "$svc" node prisma/seed-loadtest.js
done

echo "==> Done. All four databases seeded with the deterministic load-test dataset."
