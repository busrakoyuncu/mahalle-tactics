# Mahalle Tactics as a container: the game is built, then served by Caddy, which also gets and
# renews an HTTPS certificate on its own once a domain points at the server. See README, "Going
# public".

# 1. build: the static site in /app/dist
FROM node:24.11.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html tsconfig.json ./
COPY src ./src
COPY public ./public
RUN npm run build

# 2. serve: just the built files and the web server
FROM caddy:2.10-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
