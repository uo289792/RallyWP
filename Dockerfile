FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY packages/gpx/package.json packages/gpx/package.json
COPY packages/recognition/package.json packages/recognition/package.json
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8788
USER node
EXPOSE 8788
CMD ["npm", "start"]
