# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build

FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
# The server is bundled into one file, so the image needs no node_modules.
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/dist ./server/dist
COPY package.json LICENSE ./
# /data holds the SQLite database (accounts, networks, rooms) and nightly backups.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/dist/server.mjs"]
