---
title: Kubernetes
description: Deploy bunqueue dashboard to Kubernetes using the static Caddy image with Deployment, Service, and TLS Ingress.
---

# Kubernetes

The Docker image (`ghcr.io/egeominotti/bunqueue-dashboard:latest`, or a pinned release tag) is a stateless Caddy server on port **80**. It needs no volumes or session affinity.

## Deployment and Service

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: bunqueue-dashboard
spec:
  replicas: 2
  selector:
    matchLabels: { app: bunqueue-dashboard }
  template:
    metadata:
      labels: { app: bunqueue-dashboard }
    spec:
      containers:
        - name: dashboard
          image: ghcr.io/egeominotti/bunqueue-dashboard:latest
          ports: [{ containerPort: 80 }]
          readinessProbe: { httpGet: { path: /, port: 80 } }
          livenessProbe: { httpGet: { path: /, port: 80 } }
          resources:
            requests: { cpu: 10m, memory: 32Mi }
            limits: { cpu: 250m, memory: 128Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: bunqueue-dashboard
spec:
  selector: { app: bunqueue-dashboard }
  ports: [{ port: 80, targetPort: 80 }]
```

## Ingress (nginx + TLS)

Caddy handles SPA fallback (`index.html`) and returns `404` for missing `/assets/*`, so no Ingress rewrite is needed:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: bunqueue-dashboard
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  ingressClassName: nginx
  tls:
    - hosts: [dashboard.example.com]
      secretName: bunqueue-dashboard-tls
  rules:
    - host: dashboard.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service: { name: bunqueue-dashboard, port: { number: 80 } }
```

## Connect to Bunqueue

| Approach | Setup | CORS needed? |
| --- | --- | --- |
| Direct | Build with `--build-arg VITE_BUNQUEUE_URL=https://queue.example.com`, or set the URL in **[Settings](/guide/settings)** | Yes |
| Same-origin `/api` (`BUNQUEUE_URL` env) | Set `BUNQUEUE_URL=http://bunqueue.<ns>.svc.cluster.local:6790` on the container (or mount a custom `Caddyfile` at `/etc/caddy/Caddyfile`; see [Docker](/deploy/docker#quick-run-with-runtime-api-proxy)) | No |
| Same-origin `/api` (Ingress) | Add a separate Ingress for `/api` stripping `/api` before forwarding to Bunqueue (keeps rewrite rules off static assets) | No |

::: warning Protect `/api` on Ingress
Exposing `/api` publishes Bunqueue's admin API. Enable `AUTH_TOKENS` on Bunqueue (entered per session in **[Settings](/guide/settings)**) or enforce auth at the Ingress (such as OAuth2 Proxy). Never bake tokens into `VITE_*`.
:::

## Scaling and agent limits

Scale horizontally with `replicas` or an HPA targeting CPU; pods hold no state.

::: danger Static image only in shared clusters
This image has no control agent, so **[Server Control](/guide/server)** is unavailable. Do not deploy the all-in-one server inside a multi-replica cluster: its [control agent](/agent) binds `127.0.0.1` to manage a local process and database on one host. Use the [all-in-one server](/deploy/pm2) on a single VM instead.
:::
