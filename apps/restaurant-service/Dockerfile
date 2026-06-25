# =============================================================================
# restaurant-service — container image.
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/restaurant-service/Dockerfile -t food-delivery/restaurant-service .
#
# WHY a single workspace stage (not `pnpm deploy`)? This service uses Prisma.
# Prisma generates its client + native query engine INTO the pnpm virtual store
# (node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client). `pnpm deploy`
# does NOT carry that generated `.prisma/client` sibling, so a deployed image
# boots with "@prisma/client did not initialize yet". Keeping the intact pnpm
# workspace preserves the symlink farm + generated client + the alpine engine,
# and keeps the `prisma` CLI available to run `migrate deploy` on startup.
# =============================================================================

FROM node:22-alpine AS app
RUN corepack enable
WORKDIR /repo

# 1) Manifests first for a cacheable install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY packages ./packages
COPY apps/restaurant-service/package.json apps/restaurant-service/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# 2) App source, then build (build script = `prisma generate && nest build`).
#    `prisma generate` here downloads the linux-musl (alpine) query engine.
COPY apps/restaurant-service apps/restaurant-service
RUN pnpm --filter @food-delivery/restaurant-service build

# 3) Run from the service dir so Prisma finds ./prisma/schema.prisma + ./dist.
WORKDIR /repo/apps/restaurant-service
ENV NODE_ENV=production
EXPOSE 5001
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# `migrate deploy` and the seed are idempotent and need the DB reachable —
# compose gates this behind `restaurant-db: service_healthy`.
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node prisma/seed.js && node dist/main.js"]
