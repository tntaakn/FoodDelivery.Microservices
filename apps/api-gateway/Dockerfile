# =============================================================================
# api-gateway — multi-stage image (TEMPLATE).
# Completed in the application phase once the service has real deps + a build.
# Build from the REPO ROOT so the pnpm workspace + lockfile are in context:
#   docker build -f apps/api-gateway/Dockerfile -t food-delivery/api-gateway .
# =============================================================================

# ---- deps: install workspace deps with a cached pnpm store ------------------
FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY apps/api-gateway/package.json apps/api-gateway/package.json
COPY packages ./packages
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

# ---- build: compile this app and its workspace deps -------------------------
FROM deps AS build
WORKDIR /repo
COPY . .
RUN pnpm turbo run build --filter=@food-delivery/api-gateway

# ---- runtime: slim image that runs the compiled output ----------------------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/api-gateway/dist ./dist
COPY --from=build /repo/apps/api-gateway/package.json ./package.json
COPY --from=build /repo/node_modules ./node_modules
EXPOSE 5000
CMD ["node", "dist/main.js"]
