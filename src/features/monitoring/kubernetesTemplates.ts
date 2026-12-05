export interface KubernetesHaInput {
  namespace: string;
  replicas: number;
  poolSize: number;
  kedaQueue: string;
  kedaWaitingThreshold: number;
}

export interface PgPoolBudget {
  brokerPoolConnections: number;
  brokerListenConnections: number;
  workflowPoolConnections: number;
  totalConnections: number;
  recommendedMaxConnections: number;
}

function safeName(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._-]/g, '-');
  return cleaned || fallback;
}

function safeInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function calculatePgPoolBudget(
  replicas: number,
  poolSize: number,
  workflowReplicas = 0,
  workflowPoolSize = 10
): PgPoolBudget {
  const r = safeInt(replicas, 1, 200, 3);
  const p = safeInt(poolSize, 1, 200, 10);
  const wr = safeInt(workflowReplicas, 0, 200, 0);
  const wp = safeInt(workflowPoolSize, 1, 200, 10);
  const brokerPoolConnections = r * p;
  const brokerListenConnections = r; // 1 dedicated LISTEN/NOTIFY push connection per broker pod
  const workflowPoolConnections = wr * wp;
  const totalConnections =
    brokerPoolConnections + brokerListenConnections + workflowPoolConnections;
  const recommendedMaxConnections = Math.max(100, Math.ceil(totalConnections * 1.25) + 15);
  return {
    brokerPoolConnections,
    brokerListenConnections,
    workflowPoolConnections,
    totalConnections,
    recommendedMaxConnections,
  };
}

export function kubernetesDeploymentYaml(input: KubernetesHaInput): string {
  const ns = safeName(input.namespace, 'production');
  const replicas = safeInt(input.replicas, 1, 100, 3);
  const poolSize = safeInt(input.poolSize, 1, 100, 10);
  return [
    'apiVersion: apps/v1',
    'kind: Deployment',
    'metadata:',
    '  name: bunqueue',
    `  namespace: ${JSON.stringify(ns)}`,
    'spec:',
    `  replicas: ${replicas}`,
    '  selector:',
    '    matchLabels:',
    '      app: bunqueue',
    '  template:',
    '    metadata:',
    '      labels:',
    '        app: bunqueue',
    '    spec:',
    '      terminationGracePeriodSeconds: 45',
    '      containers:',
    '        - name: bunqueue',
    '          image: oven/bun:latest',
    '          command: ["bunx", "bunqueue", "start"]',
    '          ports:',
    '            - name: http',
    '              containerPort: 6790',
    '            - name: tcp',
    '              containerPort: 6789',
    '          env:',
    '            - name: DATA_PATH',
    '              value: "" # Required: disables SQLite so Active-Active PostgreSQL starts',
    '            - name: BUNQUEUE_STORAGE_DRIVER',
    '              value: "postgres"',
    '            - name: BUNQUEUE_POSTGRES_NAMESPACE',
    `              value: ${JSON.stringify(ns)}`,
    '            - name: BUNQUEUE_POSTGRES_POOL_SIZE',
    `              value: ${JSON.stringify(String(poolSize))}`,
    '            - name: SHUTDOWN_TIMEOUT_MS',
    '              value: "30000"',
    '            - name: BUNQUEUE_POSTGRES_URL',
    '              valueFrom:',
    '                secretKeyRef:',
    '                  name: bunqueue-secrets',
    '                  key: postgres-url',
    '            # Do NOT set a static BUNQUEUE_BROKER_ID across replicas;',
    '            # leave unset for auto-generated IDs or map metadata.name via fieldRef.',
    '          startupProbe:',
    '            httpGet: { path: /healthz, port: http }',
    '            failureThreshold: 30',
    '            periodSeconds: 2',
    '          livenessProbe:',
    '            httpGet: { path: /live, port: http }',
    '            periodSeconds: 10',
    '          readinessProbe:',
    '            httpGet: { path: /ready, port: http }',
    '            periodSeconds: 5',
    '            failureThreshold: 2',
    '',
  ].join('\n');
}

export function kubernetesServiceMonitorYaml(input: KubernetesHaInput): string {
  const ns = safeName(input.namespace, 'production');
  return [
    'apiVersion: monitoring.coreos.com/v1',
    'kind: ServiceMonitor',
    'metadata:',
    '  name: bunqueue',
    `  namespace: ${JSON.stringify(ns)}`,
    'spec:',
    '  selector:',
    '    matchLabels:',
    '      app: bunqueue',
    '  endpoints:',
    '    - port: http',
    '      path: /prometheus',
    '      interval: 15s',
    '',
  ].join('\n');
}

export function kubernetesKedaScaledObjectYaml(input: KubernetesHaInput): string {
  const ns = safeName(input.namespace, 'production');
  const queue = safeName(input.kedaQueue, 'emails');
  const threshold = safeInt(input.kedaWaitingThreshold, 1, 1_000_000, 100);
  const promQuery = `sum(bunqueue_queue_jobs_waiting{queue="${queue}"})`;
  return [
    'apiVersion: keda.sh/v1alpha1',
    'kind: ScaledObject',
    'metadata:',
    `  name: ${JSON.stringify(`bunqueue-workers-${queue}`)}`,
    `  namespace: ${JSON.stringify(ns)}`,
    'spec:',
    '  scaleTargetRef:',
    `    name: ${JSON.stringify(`worker-${queue}`)}`,
    '  minReplicaCount: 1',
    '  maxReplicaCount: 20',
    '  triggers:',
    '    - type: prometheus',
    '      metadata:',
    '        serverAddress: http://prometheus-operated.monitoring.svc:9090',
    `        query: ${JSON.stringify(promQuery)}`,
    `        threshold: ${JSON.stringify(String(threshold))}`,
    '',
  ].join('\n');
}
