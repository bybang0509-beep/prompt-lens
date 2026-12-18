FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY shared ./shared
COPY server ./server
COPY src ./src
COPY scripts ./scripts
COPY tests ./tests

RUN npm run build && npm test

# Persist local AI vision & translation models inside image for fast cold starts
ENV PROMPTLENS_MODEL_DIR=/app/.model-cache
ARG PRELOAD_MODELS=true
RUN if [ "$PRELOAD_MODELS" = "true" ]; then npx tsx scripts/preload-models.ts; fi

ENV NODE_ENV=production
ENV PORT=7860

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 7860) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]
