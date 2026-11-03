FROM node:22-alpine AS build

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY supabase ./supabase

RUN pnpm install --frozen-lockfile
RUN find apps packages -name '*.tsbuildinfo' -delete
RUN pnpm --filter @sumistore/contracts build \
  && pnpm --filter @sumistore/config build \
  && pnpm --filter @sumistore/security build \
  && pnpm --filter @sumistore/database build \
  && pnpm --filter @sumistore/shared build \
  && pnpm --filter @sumistore/payos build \
  && pnpm --filter @sumistore/sumistore build \
  && pnpm --filter @sumistore/admin-server build \
  && pnpm --filter @sumistore/catalog build \
  && pnpm --filter @sumistore/customer build \
  && pnpm --filter @sumistore/payments build \
  && pnpm --filter @sumistore/fulfillment build \
  && pnpm --filter @sumistore/api build \
  && pnpm --filter @sumistore/bot build \
  && pnpm --filter @sumistore/worker build
RUN pnpm --filter @sumistore/admin build

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate

COPY --from=build /app /app
RUN addgroup -S app && adduser -S -G app app \
  && chown -R app:app /app
USER app

# Compose supplies the service command. No migration is run during image start.
