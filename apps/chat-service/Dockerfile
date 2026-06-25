# =============================================================================
# chat-service — container image (HTTP chat API + Postgres/Prisma).
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/chat-service/Dockerfile -t food-delivery/chat-service .
# =============================================================================

FROM node:22-alpine AS app
RUN corepack enable
WORKDIR /repo

# 1) Manifests first for a cacheable install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY packages ./packages
COPY apps/chat-service/package.json apps/chat-service/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# 2) App source, then build (build script = `prisma generate && nest build`).
COPY apps/chat-service apps/chat-service
RUN pnpm --filter @food-delivery/chat-service build

# 3) Run from the service dir so Prisma finds ./prisma/schema.prisma + ./dist.
WORKDIR /repo/apps/chat-service
ENV NODE_ENV=production
EXPOSE 5005
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5005)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/main.js"]
