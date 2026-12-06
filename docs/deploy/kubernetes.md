---
title: Kubernetes
description: Deploy bunqueue dashboard to Kubernetes with the Helm chart (restricted Pod Security, probes, Ingress, autoscaling, Prometheus) or plain manifests.
---

# Kubernetes

The Docker image (`ghcr.io/egeominotti/bunqueue-dashboard`) is a stateless Caddy server. It needs no persistent volumes or session affinity, so any number of replicas can sit behind one Service.

## Helm chart

The chart lives in [`deploy/helm/bunqueue-dashboard`](https://github.com/egeominotti/bunqueue-dashboard/tree/main/deploy/helm/bunqueue-dashboard) and is published as an OCI artifact on every release. Its version always matches the dashboard version.

<CopyCommand command="helm install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard --namespace bunqueue --create-namespace --set bunqueue.url=http://bunqueue.bunqueue.svc.cluster.local:6790" label="Copy Helm install command" />

From a checkout, use the chart folder instead: `helm install bunqueue-dashboard ./deploy/helm/bunqueue-dashboard`. Then run `helm test bunqueue-dashboard -n bunqueue`, which calls `/-/readyz` through the Service.

### What the chart sets up

| Resource | Default |
| --- | --- |
| Deployment | `2` replicas, rolling updates with `maxUnavailable: 0`, liveness on `/-/healthz`, readiness on `/-/readyz` |
| Pod security | Kubernetes `restricted` profile: non-root user `65532`, every capability dropped, read-only root filesystem, `RuntimeDefault` seccomp, no service account token |
| Service | `ClusterIP` on port `80`, forwarding to the container port `8080` |
| PodDisruptionBudget | `maxUnavailable: 1` whenever more than one replica can run |
| Ingress, HPA, metrics Secret, ServiceMonitor | Off until enabled in values |

### Values

| Value | Purpose |
| --- | --- |
| `bunqueue.url` | Bunqueue HTTP API served at `/api` (`BUNQUEUE_URL`). Empty serves the static dashboard and the browser connects to brokers itself. |
| `brokers` | Server-managed brokers, a list of `{ id, url }`, each proxied at `/brokers/<id>` (`DASHBOARD_BROKERS`). Needs `bunqueue.url`. |
| `readOnly` | Viewer mode: every change gets `403` (`DASHBOARD_READ_ONLY`). |
| `allowDirectBrokers` | `true` or `false` to override restricted connections (`DASHBOARD_ALLOW_DIRECT_BROKERS`); `null` keeps the default. |
| `metrics.enabled`, `metrics.token` or `metrics.existingSecret` | Serve Prometheus metrics at `/-/metrics` behind a bearer token. |
| `metrics.serviceMonitor.enabled` | Create a Prometheus Operator `ServiceMonitor` that sends the token from the same Secret. |
| `ingress.*` | Ingress host, class, annotations and TLS. |
| `autoscaling.*` | HorizontalPodAutoscaler on CPU. |
| `image.digest` | Pin the image by digest instead of the chart's version tag. |

`values.schema.json` checks broker ids and URLs, the metrics token and the container port at install time, and the chart refuses combinations the image would reject (brokers without `bunqueue.url`, metrics without a token, a ServiceMonitor without metrics).

A production example:

```yaml
bunqueue:
  url: http://bunqueue.queues.svc.cluster.local:6790
brokers:
  - id: eu
    url: http://bunqueue-eu.queues.svc.cluster.local:6790
  - id: us
    url: http://bunqueue-us.queues.svc.cluster.local:6790
readOnly: true
metrics:
  enabled: true
  existingSecret: bunqueue-dashboard-metrics
  existingSecretKey: token
  serviceMonitor:
    enabled: true
ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
  hosts:
    - host: dashboard.example.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: bunqueue-dashboard-tls
      hosts:
        - dashboard.example.com
autoscaling:
  enabled: true
```

::: warning Protect the dashboard
With `bunqueue.url` set, the Ingress publishes Bunqueue's admin API at `/api`. Enable `AUTH_TOKENS` on Bunqueue (entered per session in **[Settings](/guide/settings)**) or enforce auth at the Ingress (such as OAuth2 Proxy), and rate-limit failed requests there: the image has no failed-token lockout. Never bake tokens into `VITE_*`.
:::

## Plain manifests

Without Helm, run the same hardened pod:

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
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: dashboard
          image: ghcr.io/egeominotti/bunqueue-dashboard:latest
          env:
            - { name: PORT, value: "8080" }
            - { name: BUNQUEUE_URL, value: http://bunqueue.queues.svc.cluster.local:6790 }
          ports: [{ name: http, containerPort: 8080 }]
          readinessProbe: { httpGet: { path: /-/readyz, port: http } }
          livenessProbe: { httpGet: { path: /-/healthz, port: http } }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
          resources:
            requests: { cpu: 10m, memory: 32Mi }
            limits: { memory: 128Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: bunqueue-dashboard
spec:
  selector: { app: bunqueue-dashboard }
  ports: [{ port: 80, targetPort: http }]
```

Caddy handles the SPA fallback (`index.html`) and returns `404` for missing `/assets/*`, so the Ingress needs no rewrite rules.

## Connect to Bunqueue

| Approach | Setup | CORS needed? |
| --- | --- | --- |
| Same-origin `/api` | Set `bunqueue.url` (or `BUNQUEUE_URL`) to the Bunqueue Service | No |
| Several brokers through the dashboard | Add each to `brokers` (or `DASHBOARD_BROKERS`); see [Audit log and read-only mode](/guide/audit#server-managed-brokers) | No |
| Direct | Leave `bunqueue.url` empty and set each broker URL in **[Settings](/guide/settings)**, or build with `--build-arg VITE_BUNQUEUE_URL=https://queue.example.com` | Yes |

## Scaling and agent limits

Scale horizontally with `replicaCount` or `autoscaling`; pods hold no state.

::: danger Static image only in shared clusters
This image has no control agent, so **[Server Control](/guide/server)** is unavailable. Do not deploy the all-in-one server inside a multi-replica cluster: its [control agent](/agent) binds `127.0.0.1` to manage a local process and database on one host. Use the [all-in-one server](/deploy/pm2) on a single VM instead.
:::
