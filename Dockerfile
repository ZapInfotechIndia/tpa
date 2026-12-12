FROM node:24-slim

WORKDIR /app

# Copy dependency manifest first for Docker layer caching
COPY package*.json ./
RUN npm install --omit=dev

# Copy application source & starter template catalog
COPY . .

# Persistent data folder (mount a Cloud volume here in production)
RUN mkdir -p /app/data/db /app/data/storage /app/data/keys /app/data/backups

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
