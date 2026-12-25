FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dependencies
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --legacy-peer-deps
FROM dependencies AS build
COPY frontend .
RUN npm run build
FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
RUN adduser -D -u 10001 web && chown -R web /data /config
COPY proxy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /ui/dist /srv
USER web
