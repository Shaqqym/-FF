# ÜFF API (NestJS) — sunucuya yayın için.
# Depo kökünden derlenir:  docker build -f apps/api/Dockerfile .
FROM node:22-slim
WORKDIR /app
RUN corepack enable \
 && apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY . .
# Yalnızca API ve ortak paketin bağımlılıkları kurulur (mobil uygulamalar hariç).
RUN pnpm install --frozen-lockfile --filter "@uff/api..." \
 && pnpm --filter @uff/shared build \
 && pnpm --filter @uff/api build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
WORKDIR /app/apps/api
CMD ["sh", "./start.sh"]
