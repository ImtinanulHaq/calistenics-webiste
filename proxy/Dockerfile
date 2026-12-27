FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dependencies
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --legacy-peer-deps
FROM dependencies AS build
COPY frontend .
RUN npm run build
# Keep the upstream standard module set. Rebuild only until the published
# Caddy image includes the Go, x/net and compress security fixes.
FROM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS server
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go mod init local/proxy && \
    go mod edit -require=github.com/caddyserver/caddy/v2@v2.11.9 \
        -require=github.com/klauspost/compress@v1.20.2 -require=golang.org/x/net@v0.64.0 && \
    go mod download github.com/caddyserver/caddy/v2 && \
    cp /go/pkg/mod/github.com/caddyserver/caddy/v2@v2.11.9/cmd/caddy/main.go . && \
    go build -p 2 -mod=mod -trimpath -ldflags="-s -w" -o /caddy . && \
    go mod verify
FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
RUN apk add --no-cache --upgrade 'busybox>=1.37.0-r35' 'busybox-binsh>=1.37.0-r35' 'ssl_client>=1.37.0-r35' \
    'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0'
COPY --from=server /caddy /usr/bin/caddy
RUN setcap cap_net_bind_service=+p /usr/bin/caddy && adduser -D -u 10001 web && chown -R web /data /config
COPY proxy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /ui/dist /srv
USER web
