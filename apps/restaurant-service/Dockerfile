# =============================================================================
# restaurant-service — multi-stage image (TEMPLATE).
# Completed in the application phase. Build from the REPO ROOT:
#   docker build -f apps/restaurant-service/Dockerfile -t food-delivery/restaurant-service .
# Remember: `prisma generate` must run before/within the build stage.
# =============================================================================

FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml* package.json turbo.json ./
COPY apps/restaurant-service/package.json apps/restaurant-service/package.json
COPY packages ./packages
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile || pnpm install

FROM deps AS build
WORKDIR /repo
COPY . .
RUN pnpm --filter=@food-delivery/restaurant-service exec prisma generate
RUN pnpm turbo run build --filter=@food-delivery/restaurant-service

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/restaurant-service/dist ./dist
COPY --from=build /repo/apps/restaurant-service/prisma ./prisma
COPY --from=build /repo/apps/restaurant-service/package.json ./package.json
COPY --from=build /repo/node_modules ./node_modules
EXPOSE 5001
CMD ["node", "dist/main.js"]
