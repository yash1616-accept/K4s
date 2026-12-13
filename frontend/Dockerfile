# Stage 1: Build static React bundle
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# Stage 2: Non-root Nginx serving static assets + same-origin /api reverse proxy
FROM nginxinc/nginx-unprivileged:alpine

USER root
RUN apk upgrade --no-cache \
    && rm -rf /var/cache/apk/*

ENV BACKEND_UPSTREAM=kubedeploy-backend:8000

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

USER 101:101

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/nginx-health || exit 1
