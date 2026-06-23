# =============================================================================
# payment-service — container image (VNPay integration + RabbitMQ publisher).
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/payment-service/Dockerfile -t food-delivery/payment-service .
# =============================================================================

FROM node:22-alpine AS app
RUN corepack enable
WORKDIR /repo

# 1) Manifests first for a cacheable install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY packages ./packages
COPY apps/payment-service/package.json apps/payment-service/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# 2) App source, then build.
COPY apps/payment-service apps/payment-service
RUN pnpm --filter @food-delivery/payment-service build

# 3) Run from the service dir.
WORKDIR /repo/apps/payment-service
ENV NODE_ENV=production
EXPOSE 5004
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5004)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
