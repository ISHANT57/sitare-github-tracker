# syntax=docker/dockerfile:1.7
# Multi-stage build: one small runtime image serving the API and the built SPA.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc tsconfig.base.json tsconfig.json ./
COPY artifacts/api-server/package.json artifacts/api-server/
COPY artifacts/github-tracker/package.json artifacts/github-tracker/
COPY lib/api-client-react/package.json lib/api-client-react/
COPY lib/api-spec/package.json lib/api-spec/
COPY lib/api-zod/package.json lib/api-zod/
COPY lib/db/package.json lib/db/
COPY scripts/package.json scripts/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @workspace/github-tracker run build \
 && pnpm --filter @workspace/api-server run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
# The API bundle is self-contained except for packages esbuild keeps external.
COPY --from=build --chown=app:app /app/artifacts/api-server/dist artifacts/api-server/dist
COPY --from=build --chown=app:app /app/artifacts/github-tracker/dist artifacts/github-tracker/dist
COPY --from=build --chown=app:app /app/lib/db/migrations lib/db/migrations
COPY --from=build --chown=app:app /app/node_modules node_modules
COPY --from=build --chown=app:app /app/artifacts/api-server/node_modules artifacts/api-server/node_modules
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT}/api/healthz || exit 1
CMD ["node", "--enable-source-maps", "artifacts/api-server/dist/index.mjs"]
