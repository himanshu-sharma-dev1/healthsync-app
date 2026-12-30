FROM node:22-bookworm-slim AS dependencies
WORKDIR /srv
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /srv
ENV NODE_ENV=production
COPY --from=dependencies /srv/node_modules ./node_modules
COPY server/package.json ./
COPY server/src/index.js ./src/
COPY server/src/clinic/ ./src/clinic/
COPY server/src/models/User.js ./src/models/
COPY --from=web /web/dist ./public
COPY docs/clinic/watch/ /docs/clinic/watch/
USER node
EXPOSE 5001
CMD ["node", "src/index.js"]
