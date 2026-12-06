# syntax=docker/dockerfile:1

# ---- Build stage: compile the static dashboard with Bun ----------------------
# The output is static files, identical for every target architecture, so this
# stage runs once on the builder's native platform; the runtime stage below only
# copies files, so multi-arch images need no emulation.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5-alpine AS build
WORKDIR /app

# Install dependencies first (cached until the lockfile changes).
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Build the production bundle.
COPY . .
# Optional: bake a default bunqueue server origin into the build. Leave unset to
# proxy /api/* via runtime BUNQUEUE_URL or configure it from Settings.
ARG VITE_BUNQUEUE_URL=""
ENV VITE_BUNQUEUE_URL=$VITE_BUNQUEUE_URL
RUN bun run build

# ---- Serve stage: Caddy serving the static SPA (+ optional /api proxy) -------
FROM caddy:2.10-alpine AS runtime
LABEL org.opencontainers.image.title="bunqueue-dashboard" \
      org.opencontainers.image.description="Web dashboard for a bunqueue server" \
      org.opencontainers.image.source="https://github.com/egeominotti/bunqueue-dashboard"

COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY docker/Caddyfile.proxy /etc/caddy/Caddyfile.proxy
COPY docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY --from=build /app/dist /usr/share/caddy

# The stock binary carries cap_net_bind_service as a file capability, which a
# container that drops ALL capabilities (Kubernetes "restricted" Pod Security)
# cannot exec. Root still binds :80 with Docker's default capabilities; a
# non-root user sets PORT above 1023 instead.
RUN setcap -r /usr/bin/caddy && \
    chmod 0755 /usr/local/bin/docker-entrypoint.sh && \
    caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && \
    BUNQUEUE_URL=http://127.0.0.1:6790 caddy validate --config /etc/caddy/Caddyfile.proxy --adapter caddyfile && \
    BUNQUEUE_URL=http://127.0.0.1:6790 DASHBOARD_METRICS_MODE=on DASHBOARD_METRICS_TOKEN=validate-token-0123 \
      DASHBOARD_CONNECT_MODE=self DASHBOARD_READ_ONLY_MODE=on \
      DASHBOARD_BROKER_ROUTES="$(printf 'handle_path /brokers/eu/* {\nimport read-only-on\nimport upstream http://127.0.0.1:6791\n}')" \
      caddy validate --config /etc/caddy/Caddyfile.proxy --adapter caddyfile

# PORT moves the listener (above 1023 for a non-root user, as the Helm chart does).
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-80}/-/healthz" >/dev/null 2>&1 || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
