# syntax=docker/dockerfile:1
# Multi-arch index pinned to Node22 compatible with package.json engines.
FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202 AS base
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S -G app app

FROM base AS build
ENV NODE_ENV=development NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_TELEGRAM_BOT_USERNAME
ENV NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=$NEXT_PUBLIC_TELEGRAM_BOT_USERNAME
# Public storefront values must be present during Next compilation as well as runtime.
ARG NEXT_PUBLIC_STORE_DISPLAY_NAME=PhoStore
ARG NEXT_PUBLIC_SITE_OWNER_NAME
ARG NEXT_PUBLIC_SITE_REPRESENTATIVE
ARG NEXT_PUBLIC_SITE_TAX_ID
ARG NEXT_PUBLIC_SITE_BUSINESS_REG
ARG NEXT_PUBLIC_SITE_DOMAIN=phostore.shop
ARG NEXT_PUBLIC_SITE_CONTACT_ADDRESS
ARG NEXT_PUBLIC_SITE_CONTACT_EMAIL
ARG NEXT_PUBLIC_SITE_CONTACT_PHONE
ARG NEXT_PUBLIC_BCT_VERIFIED=false
ARG NEXT_PUBLIC_BCT_URL
ARG NEXT_PUBLIC_TELEGRAM_SUPPORT_URL
ARG NEXT_PUBLIC_FACEBOOK_URL
ARG NEXT_PUBLIC_ZALO_URL
ENV NEXT_PUBLIC_STORE_DISPLAY_NAME=$NEXT_PUBLIC_STORE_DISPLAY_NAME \
    NEXT_PUBLIC_SITE_OWNER_NAME=$NEXT_PUBLIC_SITE_OWNER_NAME \
    NEXT_PUBLIC_SITE_REPRESENTATIVE=$NEXT_PUBLIC_SITE_REPRESENTATIVE \
    NEXT_PUBLIC_SITE_TAX_ID=$NEXT_PUBLIC_SITE_TAX_ID \
    NEXT_PUBLIC_SITE_BUSINESS_REG=$NEXT_PUBLIC_SITE_BUSINESS_REG \
    NEXT_PUBLIC_SITE_DOMAIN=$NEXT_PUBLIC_SITE_DOMAIN \
    NEXT_PUBLIC_SITE_CONTACT_ADDRESS=$NEXT_PUBLIC_SITE_CONTACT_ADDRESS \
    NEXT_PUBLIC_SITE_CONTACT_EMAIL=$NEXT_PUBLIC_SITE_CONTACT_EMAIL \
    NEXT_PUBLIC_SITE_CONTACT_PHONE=$NEXT_PUBLIC_SITE_CONTACT_PHONE \
    NEXT_PUBLIC_BCT_VERIFIED=$NEXT_PUBLIC_BCT_VERIFIED \
    NEXT_PUBLIC_BCT_URL=$NEXT_PUBLIC_BCT_URL \
    NEXT_PUBLIC_TELEGRAM_SUPPORT_URL=$NEXT_PUBLIC_TELEGRAM_SUPPORT_URL \
    NEXT_PUBLIC_FACEBOOK_URL=$NEXT_PUBLIC_FACEBOOK_URL \
    NEXT_PUBLIC_ZALO_URL=$NEXT_PUBLIC_ZALO_URL
# Public project origin only; needed to bake the exact Next Image host allowlist.
ARG SUPABASE_URL
ENV SUPABASE_URL=$SUPABASE_URL
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY supabase ./supabase
COPY scripts/prepare-admin-build.mjs ./scripts/prepare-admin-build.mjs
RUN pnpm install --frozen-lockfile
RUN find apps packages -name '*.tsbuildinfo' -delete
RUN pnpm -r --filter '!@sumistore/admin' --if-present build
RUN NODE_ENV=production pnpm --filter @sumistore/admin build && mkdir -p apps/admin/public
COPY deploy/*.mjs ./deploy/
# deploy --legacy resolves pnpm workspace packages without changing workspace injection settings.
RUN pnpm --filter @sumistore/api deploy --legacy --prod /out/api \
 && pnpm --filter @sumistore/bot deploy --legacy --prod /out/bot \
 && pnpm --filter @sumistore/worker deploy --legacy --prod /out/worker
RUN node deploy/check-runtime-lock.mjs && node deploy/prepare-runtime.mjs

# Test harness only. Never referenced by production Compose or pushed as a release service.
FROM base AS qa
COPY --from=build --chown=app:app /app /app
USER app

FROM base AS api
COPY --from=build --chown=app:app /out/api/ /app/
COPY --from=build --chown=app:app /app/pnpm-workspace.yaml /app/pnpm-workspace.yaml
COPY --from=build --chown=app:app /app/supabase/migrations /app/supabase/migrations
COPY --from=build --chown=app:app /app/deploy /app/deploy
USER app
CMD ["node", "dist/index.js"]

FROM base AS bot
COPY --from=build --chown=app:app /out/bot/ /app/
COPY --from=build --chown=app:app /app/pnpm-workspace.yaml /app/pnpm-workspace.yaml
COPY --from=build --chown=app:app /app/supabase/migrations /app/supabase/migrations
COPY --from=build --chown=app:app /app/deploy /app/deploy
USER app
CMD ["node", "dist/index.js"]

FROM base AS worker
COPY --from=build --chown=app:app /out/worker/ /app/
COPY --from=build --chown=app:app /app/pnpm-workspace.yaml /app/pnpm-workspace.yaml
COPY --from=build --chown=app:app /app/supabase/migrations /app/supabase/migrations
COPY --from=build --chown=app:app /app/deploy /app/deploy
USER app
CMD ["node", "dist/index.js"]

FROM base AS admin
COPY --from=build --chown=app:app /app/apps/admin/.next/standalone/ /app/
COPY --from=build --chown=app:app /app/apps/admin/.next/static/ /app/apps/admin/.next/static/
COPY --from=build --chown=app:app /app/apps/admin/public/ /app/apps/admin/public/
COPY --from=build --chown=app:app /app/pnpm-workspace.yaml /app/pnpm-workspace.yaml
COPY --from=build --chown=app:app /app/supabase/migrations /app/supabase/migrations
COPY --from=build --chown=app:app /app/deploy /app/deploy
ENV HOSTNAME=0.0.0.0 PORT=3000
USER app
CMD ["node", "apps/admin/server.js"]
