# ----------------------------
# 1. Dependencies stage
# ----------------------------
FROM node:22-alpine3.23 AS deps
# Patch OS-level CVEs (openssl 3.5.7-r0 etc.) up-front so every downstream
# stage inherits a clean base. --no-cache keeps the layer small.
RUN apk upgrade --no-cache && \
    apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

# ----------------------------
# 2. Builder stage
# ----------------------------
FROM node:22-alpine3.23 AS builder
RUN apk upgrade --no-cache
WORKDIR /app

# NEXT_PUBLIC_* vars must be present at build time to be inlined into the
# client bundle. docker-compose reads .env from the repo root and passes
# these in via --build-arg; we promote them to ENV so `next build` picks
# them up.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_IMAGE_HOST
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_IMAGE_HOST=${NEXT_PUBLIC_IMAGE_HOST} \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Guarantee /app/public exists so the runner-stage COPY has a source,
# even when the repo has no public/ directory.
RUN mkdir -p /app/public
RUN npm run build

# ----------------------------
# 3. Runner (production)
# ----------------------------
FROM node:22-alpine3.23 AS runner
WORKDIR /app
# CRITICAL: upgrade openssl/libcrypto3/libssl3 and friends in the FINAL image.
# This is what the ECR/Inspector scanner reads. dumb-init handles PID 1 signals
# so SIGTERM from the orchestrator actually shuts Next.js down cleanly.
RUN apk upgrade --no-cache && \
    apk add --no-cache dumb-init wget && \
    rm -rf /var/cache/apk/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Non-root user (uid/gid pinned so k8s securityContext / ECS task defs match)
RUN addgroup -g 1001 -S nextjs && \
    adduser  -u 1001 -S nextjs -G nextjs

# Standalone output ships a self-contained server.js with only the traced
# node_modules Next actually needs. Requires `output: 'standalone'` in
# next.config.mjs.
COPY --from=builder --chown=nextjs:nextjs /app/public ./public
COPY --from=builder --chown=nextjs:nextjs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

CMD ["dumb-init", "node", "server.js"]
