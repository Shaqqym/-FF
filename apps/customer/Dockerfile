# ÜFF müşteri web sitesi (Expo web sürümü + yasal sayfalar) — sunucuya yayın için.
# Depo kökünden derlenir:  docker build -f apps/customer/Dockerfile .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable

# API adresi derleme sırasında uygulamaya gömülür (ör. https://api-xxxx.up.railway.app).
ARG EXPO_PUBLIC_API_URL
ENV EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL
# Sitenin kendi adresi (ör. https://www.uff.com.tr); verilirse sitemap.xml üretilir.
ARG SITE_URL
ENV SITE_URL=$SITE_URL
ENV EXPO_NO_TELEMETRY=1

COPY . .
RUN test -n "$EXPO_PUBLIC_API_URL" || (echo "EXPO_PUBLIC_API_URL verilmeli" && exit 1) \
 && pnpm install --frozen-lockfile --filter "@uff/customer..." \
 && pnpm --filter @uff/shared build \
 && pnpm --filter @uff/customer build:web

FROM node:22-slim
WORKDIR /site
COPY --from=build /app/apps/customer/dist ./dist
COPY --from=build /app/apps/customer/web/server.mjs ./server.mjs
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs", "dist"]
