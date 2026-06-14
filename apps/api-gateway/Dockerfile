# =============================================================================
# api-gateway — multi-stage image.
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/api-gateway/Dockerfile -t food-delivery/api-gateway .
#
# pnpm uses an isolated (symlinked) node_modules, so the naive
# "COPY /repo/node_modules" does NOT work — the app's deps live behind absolute
# symlinks. We use `pnpm deploy` to materialize a self-contained, de-symlinked
# PROD-only dependency tree for just this app, then copy that into a slim image.
# =============================================================================

# ---- base: pnpm via corepack -------------------------------------------------
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

# ---- deps: install workspace deps with a cached pnpm store -------------------
FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY apps/api-gateway/package.json apps/api-gateway/package.json
COPY packages ./packages
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ---- build: compile this app, then emit a prod-only deploy bundle ------------
FROM deps AS build
COPY . .
RUN pnpm turbo run build --filter=@food-delivery/api-gateway
# `deploy --prod` flattens symlinks and drops devDependencies into /app-deploy
# (includes the compiled dist/ since the build above already produced it).
RUN pnpm --filter=@food-delivery/api-gateway deploy --prod --legacy /app-deploy

# ---- runtime: slim image that runs the compiled output ----------------------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app-deploy/dist ./dist
COPY --from=build /app-deploy/node_modules ./node_modules
COPY --from=build /app-deploy/package.json ./package.json
EXPOSE 5000
# Liveness probe hits the gateway's own GET /health (Node 22 has global fetch).
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
