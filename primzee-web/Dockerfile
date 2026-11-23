# syntax=docker/dockerfile:1
# Build needs the API (pages prerender from it): docker build --network host --build-arg API_URL=http://localhost:8000 .
FROM node:20-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-slim AS build
WORKDIR /app
ARG API_URL
ARG NEXT_PUBLIC_API_URL=https://api.primzee.com
ARG NEXT_PUBLIC_SITE_URL=https://primzee.com
ARG DEPLOYMENT_VERSION
ENV API_URL=$API_URL NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL DEPLOYMENT_VERSION=$DEPLOYMENT_VERSION NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
# The same release id as the build: a mismatch turns every click into a full reload.
ARG DEPLOYMENT_VERSION
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 DEPLOYMENT_VERSION=$DEPLOYMENT_VERSION
RUN useradd --create-home --uid 10001 app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
CMD ["node", "server.js"]
