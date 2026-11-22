# Independent V2 image. Existing root Dockerfile and V1 services are untouched.
FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202 AS build
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1 ENV_FILE=/dev/null
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api-v2 ./apps/api-v2
COPY packages/database ./packages/database
COPY packages/config ./packages/config
COPY packages/catalog ./packages/catalog
COPY packages/contracts ./packages/contracts
COPY packages/customer ./packages/customer
COPY packages/fulfillment ./packages/fulfillment
COPY packages/payments ./packages/payments
COPY packages/payos ./packages/payos
COPY packages/security ./packages/security
COPY packages/shared ./packages/shared
COPY packages/sumistore ./packages/sumistore
RUN pnpm install --frozen-lockfile
RUN find apps packages -name '*.tsbuildinfo' -delete
RUN pnpm --filter @sumistore/api-v2... build
RUN pnpm --filter @sumistore/api-v2 deploy --legacy --prod /out/api-v2

FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202 AS runtime
WORKDIR /app
RUN addgroup -S app && adduser -S -G app app
COPY --from=build --chown=app:app /out/api-v2 /app
ENV NODE_ENV=production API_V2_HOST=0.0.0.0 API_V2_PORT=3002
USER app
EXPOSE 3002
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3002/api/v2/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
