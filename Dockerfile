# ── Backend — Node.js 20 ─────────────────────────────────────────
FROM node:20-alpine

# Instalar pg_isready para healthcheck
RUN apk add --no-cache postgresql-client

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

# Hacer ejecutable el entrypoint
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["sh", "docker-entrypoint.sh"]
