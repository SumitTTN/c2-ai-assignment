FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY data/documents ./data/documents
# The keys and audit log live here; docker-compose mounts a named volume on this folder.
RUN mkdir -p /app/data/db && chown -R node:node /app/data/db
ENV GKA_DB_PATH=/app/data/db/gka.db GKA_HOST=0.0.0.0
USER node
EXPOSE 8000 8001
CMD ["node", "dist/src/api/main.js"]
