# One file, three images: `tools` (migrations, categories, demo data, administrator), `api` and `web`.
# Nothing secret is needed to build, and nothing secret ends up inside.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
# pnpm itself is kept in the image, readable by everyone, so nothing is downloaded when a container starts.
ENV COREPACK_HOME=/opt/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack install && chmod -R a+rX /opt/corepack
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

FROM deps AS source
COPY tsconfig*.json ./
COPY packages packages
RUN pnpm --filter @zelo/shared build

FROM source AS tools
COPY apps/api apps/api
RUN pnpm --filter @zelo/api build
USER node
# The client was generated above, and this user may not write there.
CMD ["pnpm", "--filter", "@zelo/api", "db:release"]

FROM tools AS api-files
USER root
# Only what the server needs to run: no compiler, no test tools.
RUN pnpm --filter @zelo/api --prod deploy --legacy /out && rm -rf /out/src /out/test && cp -r apps/api/dist /out/dist

FROM base AS api
ENV NODE_ENV=production STORAGE_DIR=/data
COPY --from=api-files /out ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM source AS web-build
# The name is part of the pages, so changing it means building again.
ARG NEXT_PUBLIC_BRAND_NAME=Zelo
ENV NEXT_PUBLIC_BRAND_NAME=$NEXT_PUBLIC_BRAND_NAME API_INTERNAL_URL=http://api:4000 NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
RUN pnpm --filter @zelo/web build

FROM base AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=web-build /app/apps/web/.next/standalone ./
COPY --from=web-build /app/apps/web/.next/static apps/web/.next/static
COPY --from=web-build /app/apps/web/public* apps/web/public/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/robots.txt').then((r) => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
