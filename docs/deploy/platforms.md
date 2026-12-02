---
title: Hosting Platforms
description: Deploy the bunqueue dashboard static build or Docker image to Vercel, Netlify, Cloudflare Pages, GitHub Pages, Render, Fly.io, Railway, and Google Cloud Run.
---

# Hosting Platforms

Deploy the dashboard on any managed host using either the **static SPA build** (`dist/`) or the published **[Docker image](/deploy/docker)** (`ghcr.io/egeominotti/bunqueue-dashboard:latest`).

## Before you deploy

Every static host uses the same **Bun** build:

```bash
bun install && bun run build   # → dist/
```

Set `VITE_BUNQUEUE_URL` as a build-time variable on the platform, or leave it unset and enter your broker URL in **[Settings](/guide/settings)** at runtime. Never put secrets in `VITE_*`.

On a static host, the browser calls Bunqueue directly, so enable CORS on your Bunqueue server for the hosted dashboard origin. Unknown routes must also rewrite to `/index.html` so React Router deep links and page refreshes do not `404`.

## Static hosts

| Platform | Build command | Output | SPA fallback |
| --- | --- | --- | --- |
| Vercel | `bun run build` | `dist` | `vercel.json` |
| Netlify | `bun run build` | `dist` | `netlify.toml` |
| Cloudflare Pages | `bun run build` | `dist` | `public/_redirects` |
| GitHub Pages | `VITE_BASE=/<repo>/ bun run build` | `dist` | `dist/404.html` |
| Render | `bun install && bun run build` | `dist` | Dashboard Rewrite rule |

### Vercel

Add `vercel.json` to the repository root:

```json
{
  "buildCommand": "bun run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Set `VITE_BUNQUEUE_URL` under **Project Settings → Environment Variables**, then deploy with `vercel --prod` or Git integration. Vercel serves matching files in `dist/` before applying the fallback rewrite.

### Netlify

Add `netlify.toml` to the repository root:

```toml
[build]
  command = "bun run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

Netlify serves existing static files first and applies the `200` rewrite only to unmatched SPA routes.

### Cloudflare Pages

Configure the build command as `bun run build` and the output directory as `dist` in the Cloudflare dashboard.

Add `public/_redirects` so Vite copies it into `dist/` automatically:

```txt
/*    /index.html    200
```

Cloudflare Pages serves matching files in `dist/` first and falls back to `index.html` for client-side routes.

### GitHub Pages

Project sites serve under a repository sub-path, so set `VITE_BASE` with a trailing slash and copy `index.html` to `404.html` as the SPA fallback:

```bash
VITE_BASE=/your-repo/ bun run build
cp dist/index.html dist/404.html
```

Deploy `dist/` with `actions/deploy-pages`.

### Render (Static Site)

Create a **Static Site** connected to your repository with build command `bun install && bun run build` and publish directory `dist`.

Add a Redirect/Rewrite rule with Source `/*`, Destination `/index.html`, and Action **Rewrite**.

## Container hosts

Container hosts run the official [Docker image](/deploy/docker) on **port 80**. Caddy already handles `gzip`/`zstd` compression, security headers, and SPA history-API fallback with no extra config.

### Fly.io

```bash
fly launch --image ghcr.io/egeominotti/bunqueue-dashboard:latest
# Confirm internal_port = 80 in fly.toml, then deploy:
fly deploy
```

Fly terminates TLS automatically.

### Railway

Create a project from the repository (`Dockerfile`) or deploy the image `ghcr.io/egeominotti/bunqueue-dashboard:latest` directly, and set the service port to **80**.

### Google Cloud Run

```bash
gcloud run deploy bunqueue-dashboard \
  --image ghcr.io/egeominotti/bunqueue-dashboard:latest \
  --port 80 \
  --allow-unauthenticated \
  --region europe-west1
```

Cloud Run provides managed HTTPS, a public URL, and scale-to-zero automatically.

## Same-origin proxy and Server Control

::: info Static builds have no control agent
All platforms on this page deploy the **static SPA**. There is no control agent, and browsers connect to Bunqueue directly unless you set `-e BUNQUEUE_URL=...` (or mount a custom [Caddyfile](/deploy/docker#quick-run-with-runtime-api-proxy)) on a container host. For a built-in same-origin `/api/*` proxy and **[Server Control](/guide/server)**, deploy the **[all-in-one server](/deploy/pm2)** on a VM under PM2 or systemd.
:::
