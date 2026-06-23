# =============================================================================
# cart-service — container image (Redis-backed cart; RabbitMQ publisher).
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/cart-service/Dockerfile -t food-delivery/cart-service .
#
# No Prisma here (the cart lives in Redis), but we keep the same single
# workspace stage as the sibling services for a consistent, reliable layout
# (pnpm's symlinked node_modules does not survive a naive copy — see gateway's
# Dockerfile note; the intact workspace sidesteps that).
# =============================================================================

FROM node:22-alpine AS app
RUN corepack enable
WORKDIR /repo

# 1) Manifests first for a cacheable install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY packages ./packages
COPY apps/cart-service/package.json apps/cart-service/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# 2) App source, then build (build script = `nest build`).
COPY apps/cart-service apps/cart-service
RUN pnpm --filter @food-delivery/cart-service build

# 3) Run from the service dir.
WORKDIR /repo/apps/cart-service
ENV NODE_ENV=production
EXPOSE 5002
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5002)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
