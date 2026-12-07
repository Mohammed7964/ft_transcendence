FROM oven/bun:1 AS frontend

WORKDIR /app

COPY apps/frontend/package.json apps/frontend/bun.lock ./
RUN bun install --frozen-lockfile

COPY apps/frontend .
ARG VITE_API_URL=/api
RUN bun run build

FROM nginx:1.27-alpine

RUN apk add --no-cache openssl && mkdir -p /etc/nginx/certs && \
    openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout /etc/nginx/certs/key.pem \
    -out /etc/nginx/certs/cert.pem \
    -subj "/CN=localhost"

COPY dk/nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /app/dist /usr/share/nginx/html
