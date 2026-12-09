# ÜFF'LETEN restoran paneli (Next.js) — sunucuya yayın için.
# Depo kökünden derlenir:  docker build -f apps/restaurant-panel/Dockerfile .
FROM node:22-slim
WORKDIR /app
RUN corepack enable

# API adresi derleme sırasında sayfalara gömülür (ör. https://uff-api.up.railway.app).
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1

COPY . .
RUN pnpm install --frozen-lockfile --filter "@uff/restaurant-panel..." \
 && pnpm --filter @uff/shared build \
 && pnpm --filter @uff/restaurant-panel build

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001
WORKDIR /app/apps/restaurant-panel
CMD ["sh", "-c", "exec /app/node_modules/.bin/next start -H 0.0.0.0 -p ${PORT:-3001}"]
