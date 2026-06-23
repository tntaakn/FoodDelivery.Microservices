# =============================================================================
# order-service — container image (HTTP server + RabbitMQ consumer).
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/order-service/Dockerfile -t food-delivery/order-service .
#
# WHY a single workspace stage (not `pnpm deploy`)? See the note in
# apps/restaurant-service/Dockerfile — Prisma's generated client + native engine
# live in the pnpm virtual store and `pnpm deploy` does not carry them. Keeping
# the intact workspace also keeps the `prisma` CLI for `migrate deploy` on boot.
# =============================================================================

FROM node:22-alpine AS app
RUN corepack enable
WORKDIR /repo

# 1) Manifests first for a cacheable install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY packages ./packages
COPY apps/order-service/package.json apps/order-service/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# 2) App source, then build (build script = `prisma generate && nest build`).
COPY apps/order-service apps/order-service
RUN pnpm --filter @food-delivery/order-service build

# 3) Run from the service dir so Prisma finds ./prisma/schema.prisma + ./dist.
WORKDIR /repo/apps/order-service
ENV NODE_ENV=production
EXPOSE 5003
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5003)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# `migrate deploy` is idempotent and needs the DB reachable — compose gates this
# behind `order-db: service_healthy`. Then boot the hybrid HTTP+RMQ app.
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/main.js"]
