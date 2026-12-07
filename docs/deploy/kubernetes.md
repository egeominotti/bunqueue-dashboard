---
title: Kubernetes
description: Deploy bunqueue dashboard to Kubernetes with the Helm chart or plain manifests, with restricted Pod Security, probes, Ingress, and autoscaling.
---

# Kubernetes

Deploy the [Docker image](/deploy/docker) with the Helm chart. The pods hold no state, so any number of replicas can sit behind one Service, with no volumes and no session affinity.

## Before you start

- A cluster on Kubernetes `1.25` or later, and Helm 3 with OCI support.
- The in-cluster URL of your Bunqueue HTTP API, such as `http://bunqueue.bunqueue.svc.cluster.local:6790`.

## Steps

1. Install the chart. Its version always matches the dashboard version.

   <CopyCommand command="helm install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard --namespace bunqueue --create-namespace --set bunqueue.url=http://bunqueue.bunqueue.svc.cluster.local:6790" label="Copy Helm install command" />

2. Wait for the rollout.

   ```bash
   kubectl -n bunqueue rollout status deploy/bunqueue-dashboard
   ```

3. Open it locally, before you add an Ingress.

   ```bash
   kubectl -n bunqueue port-forward svc/bunqueue-dashboard 8080:80
   ```

From a checkout, install the chart folder instead: `helm install bunqueue-dashboard ./deploy/helm/bunqueue-dashboard`.

## Check that it works

```bash
helm test bunqueue-dashboard -n bunqueue
```

The test calls `/-/readyz` through the Service.

## What the chart creates

| Resource | Default |
| --- | --- |
| Deployment | `2` replicas, rolling updates with `maxUnavailable: 0`, liveness on `/-/healthz`, readiness on `/-/readyz` |
| Pod security | Kubernetes `restricted` profile: non-root user `65532`, every capability dropped, read-only root filesystem, `RuntimeDefault` seccomp, no service account token |
| Service | `ClusterIP` on port `80`, forwarding to container port `8080` |
| PodDisruptionBudget | `maxUnavailable: 1` whenever more than one replica can run |
| Ingress, HPA, metrics Secret, ServiceMonitor | Off until you enable them |

## Values

| Value | Purpose |
| --- | --- |
| `bunqueue.url` | Bunqueue HTTP API served at `/api` (`BUNQUEUE_URL`). Empty serves the static dashboard and the browser connects to brokers itself. |
| `brokers` | Server-managed brokers, a list of `{ id, url }`, each proxied at `/brokers/<id>` (`DASHBOARD_BROKERS`). Needs `bunqueue.url`. |
| `readOnly` | Viewer mode: every change gets `403` (`DASHBOARD_READ_ONLY`) |
| `allowDirectBrokers` | `true` or `false` overrides restricted connections (`DASHBOARD_ALLOW_DIRECT_BROKERS`). `null` keeps the default. |
| `metrics.enabled` with `metrics.token` or `metrics.existingSecret` | Serve Prometheus metrics at `/-/metrics` behind a bearer token |
| `metrics.serviceMonitor.enabled` | Create a Prometheus Operator `ServiceMonitor` that sends the token from the same Secret |
| `ingress.*` | Ingress host, class, annotations, and TLS |
| `autoscaling.*` | HorizontalPodAutoscaler on CPU |
| `image.digest` | Pin the image by digest instead of the chart's version tag |

The chart validates values at install time (`values.schema.json`): broker ids and URLs, the metrics token, and the container port. It also refuses combinations the image would reject: brokers without `bunqueue.url`, metrics without a token, and a ServiceMonitor without metrics.

### Production example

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

Apply it with `helm upgrade --install bunqueue-dashboard oci://ghcr.io/egeominotti/charts/bunqueue-dashboard -n bunqueue -f values.yaml`.

## Without Helm

::: details Plain manifests for the same hardened pod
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
:::

The container serves `index.html` for client routes and answers `404` for missing `/assets/*`, so the Ingress needs no rewrite rules.

## Connect to Bunqueue

| Approach | Setup | CORS needed |
| --- | --- | --- |
| Same-origin `/api` | Set `bunqueue.url` (or `BUNQUEUE_URL`) to the Bunqueue Service | No |
| Several brokers through the dashboard | Add each to `brokers` (or `DASHBOARD_BROKERS`) | No |
| Direct | Leave `bunqueue.url` empty and set each broker URL in [Settings](/guide/settings), or build the image with `--build-arg VITE_BUNQUEUE_URL=https://queue.example.com` | Yes |

## Limits

::: warning Protect the dashboard
With `bunqueue.url` set, the Ingress publishes Bunqueue's admin API at `/api`. Enable `AUTH_TOKENS` on Bunqueue, or enforce authentication at the Ingress (such as OAuth2 Proxy). Never put tokens in `VITE_*`.
:::

- **No failed-token lockout.** The image does not rate-limit wrong tokens. Do it at the Ingress.
- **No control agent.** [Server Control](/guide/server) is unavailable in this image.
- **Do not run the all-in-one server in a multi-replica cluster.** Its control agent binds `127.0.0.1` to manage one local process and database. Run it on a single VM instead: see [PM2 & All-in-One](/deploy/pm2).

## Related

- [Docker](/deploy/docker): what the image does and every variable it reads.
- [Audit & Read-only](/guide/audit#server-managed-brokers): managed brokers and restricted connections.
- [Fleet](/guide/fleet): view several brokers and Active-Active clusters together.
- [Configuration](/configuration): all settings in one place.
