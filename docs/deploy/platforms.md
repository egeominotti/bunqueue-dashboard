---
title: Hosting Platforms
description: Deploy the static build or the Docker image to Vercel, Netlify, Cloudflare Pages, GitHub Pages, Render, Fly.io, Railway, or Cloud Run.
---

# Hosting Platforms

Deploy the static build (`dist/`) to a static host, or the [Docker image](/deploy/docker) to a container host.

## Before you start

- A static host serves only the UI. The browser calls Bunqueue directly, so Bunqueue must allow the dashboard origin through CORS. Start it with `CORS_ALLOW_ORIGIN=https://your-dashboard.example.com` (comma-separated for several origins).
- There is no control agent on any platform here, so [Server Control](/guide/server) is unavailable. For that, run the [all-in-one server](/deploy/pm2) on a VM.
- Never put secrets in `VITE_*` variables. They are compiled into public JavaScript.

## Steps

1. Build the site. The output is `dist/`.

   ```bash
   bun install && bun run build
   ```

2. Set `VITE_BUNQUEUE_URL` as a build variable on the platform, or leave it unset and enter the broker URL in [Settings](/guide/settings).
3. Make unknown routes fall back to `/index.html`, so deep links and refreshes do not answer `404`. Each platform below shows how.

## Static hosts

| Platform | Build command | Output | Fallback |
| --- | --- | --- | --- |
| Vercel | `bun run build` | `dist` | `vercel.json` |
| Netlify | `bun run build` | `dist` | `netlify.toml` |
| Cloudflare Pages | `bun run build` | `dist` | `public/_redirects` |
| GitHub Pages | `VITE_BASE=/<repo>/ bun run build` | `dist` | `dist/404.html` |
| Render | `bun install && bun run build` | `dist` | Rewrite rule |

Every platform serves an existing file first and applies the fallback only to unmatched routes.

### Vercel

Add `vercel.json` to the repository root, then deploy with `vercel --prod` or the Git integration. Set `VITE_BUNQUEUE_URL` under **Project Settings > Environment Variables**.

```json
{
  "buildCommand": "bun run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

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

### Cloudflare Pages

Set the build command to `bun run build` and the output directory to `dist`. Add `public/_redirects`, which Vite copies into `dist/`:

```txt
/*    /index.html    200
```

### GitHub Pages

A project site lives under a repository sub-path. Set `VITE_BASE` with a trailing slash, copy `index.html` to `404.html` as the fallback, and deploy `dist/` with `actions/deploy-pages`.

```bash
VITE_BASE=/your-repo/ bun run build
cp dist/index.html dist/404.html
```

### Render

Create a **Static Site** with build command `bun install && bun run build` and publish directory `dist`. Add a rule with Source `/*`, Destination `/index.html`, and Action **Rewrite**.

## Container hosts

Container hosts run the [Docker image](/deploy/docker) on port `80`. It already handles compression, security headers, and the route fallback. Set `BUNQUEUE_URL` on the service to turn on the same-origin `/api` proxy.

### Fly.io

```bash
fly launch --image ghcr.io/egeominotti/bunqueue-dashboard:latest
fly deploy
```

Confirm `internal_port = 80` in `fly.toml` before you deploy. Fly terminates TLS for you.

### Railway

Create a project from the repository (it uses the `Dockerfile`), or deploy `ghcr.io/egeominotti/bunqueue-dashboard:latest` directly. Set the service port to `80`.

### Google Cloud Run

```bash
gcloud run deploy bunqueue-dashboard \
  --image ghcr.io/egeominotti/bunqueue-dashboard:latest \
  --port 80 \
  --allow-unauthenticated \
  --region europe-west1
```

Cloud Run adds managed HTTPS, a public URL, and scale to zero.

## Check that it works

Open a deep link such as `/queues` and refresh the page. A `404` means the fallback rule is missing. A page that loads with request errors means the Bunqueue URL or CORS is wrong: see [Troubleshooting](/troubleshooting#connecting-to-bunqueue).

## Related

- [Deployment](/deploy/): compare the options.
- [Docker](/deploy/docker): every variable of the image.
- [Configuration](/configuration#static-build): the build-time variables.
