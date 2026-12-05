import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import {
  groupFailures,
  normalizeFailure,
  redactSecrets,
} from '../src/features/discovery/failureGroups';
import {
  calculatePgPoolBudget,
  kubernetesDeploymentYaml,
  kubernetesKedaScaledObjectYaml,
  kubernetesServiceMonitorYaml,
} from '../src/features/monitoring/kubernetesTemplates';
import { KubernetesToolkit } from '../src/features/monitoring/KubernetesToolkit';
import { MonitoringSetup } from '../src/features/monitoring/MonitoringSetup';
import { McpTransportSetup } from '../src/pages/control/mcp/McpTransportSetup';
import { buildStreamableHttpCommand, DEFAULT_HTTP_OPTIONS } from '../src/pages/control/mcp/setup';
import { EnvVarsEditor } from '../src/pages/control/server/EnvVarsEditor';
import { ensureDom } from './domSetup';

const cleanups: Array<() => void> = [];

function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

beforeEach(() => ensureDom());
afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
});

describe('Bunqueue 2.9.26 Kubernetes manifests, MCP PG, Env presets & DLQ triage', () => {
  test('generates Kubernetes HA manifests, KEDA ScaledObject, and accurate PG pool sizing', () => {
    expect(calculatePgPoolBudget(4, 10, 2, 8)).toEqual({
      brokerPoolConnections: 40,
      brokerListenConnections: 4,
      workflowPoolConnections: 16,
      totalConnections: 60,
      recommendedMaxConnections: 100,
    });
    const high = calculatePgPoolBudget(20, 12, 4, 10);
    expect(high.totalConnections).toBe(300);
    expect(high.recommendedMaxConnections).toBe(390);

    const k8s = {
      namespace: 'orders',
      replicas: 3,
      poolSize: 12,
      kedaQueue: 'billing',
      kedaWaitingThreshold: 50,
    };
    const deploy = kubernetesDeploymentYaml(k8s);
    expect(deploy).toContain('terminationGracePeriodSeconds: 45');
    expect(deploy).toContain('path: /ready');
    expect(deploy).toContain('value: ""');
    expect(kubernetesServiceMonitorYaml(k8s)).toContain('kind: ServiceMonitor');
    const kedaYaml = kubernetesKedaScaledObjectYaml(k8s);
    const parsedKeda = Bun.YAML.parse(kedaYaml) as {
      spec: { triggers: Array<{ metadata: { query: string } }> };
    };
    expect(parsedKeda.spec.triggers[0].metadata.query).toBe(
      'sum(bunqueue_queue_jobs_waiting{queue="billing"})'
    );

    const toolkit = mount(createElement(KubernetesToolkit));
    expect(toolkit.textContent).toContain('PostgreSQL 17–19 Active-Active HA connection budget');

    const monitoring = mount(createElement(MemoryRouter, null, createElement(MonitoringSetup)));
    const k8sTab = [...monitoring.querySelectorAll('button[role="tab"]')].find((b) =>
      b.textContent?.includes('Kubernetes')
    );
    act(() => k8sTab?.click());
    expect(monitoring.textContent).toContain('KEDA ScaledObject');
  });

  test('supports MCP PG workflow store, EnvVarsEditor K8s warning, and DLQ secret redaction', () => {
    const cmd = buildStreamableHttpCommand({
      ...DEFAULT_HTTP_OPTIONS,
      workflowPostgresUrl: 'postgres://pg.internal:5432/bunqueue',
      workflowPostgresNamespace: 'orders',
    });
    expect(cmd).toContain(
      'BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL=postgres://pg.internal:5432/bunqueue'
    );
    expect(cmd).toContain('BUNQUEUE_MCP_WORKFLOW_POSTGRES_NAMESPACE=orders');

    const mcpHost = mount(createElement(McpTransportSetup));
    const httpTab = [...mcpHost.querySelectorAll('button[role="tab"]')].find((b) =>
      b.textContent?.includes('Streamable HTTP')
    );
    act(() => httpTab?.click());
    expect(mcpHost.textContent).toContain('BUNQUEUE_MCP_WORKFLOW_POSTGRES_URL');

    const envHost = mount(
      createElement(EnvVarsEditor, {
        value: { BUNQUEUE_BROKER_ID: 'static-id' },
        onChange: () => undefined,
      })
    );
    expect(envHost.textContent).toContain('Kubernetes HA warning');
    expect(envHost.textContent).toContain('+ TRUST_PROXY');
    expect(envHost.textContent).toContain('+ BUNQUEUE_POSTGRES_STATEMENT_TIMEOUT_MS');

    const scrubbed = redactSecrets(
      'Bearer eyJhbGciOiJIUzI1NiJ9.abcdefghijkl.mnopqrstuvwx postgres://admin:s3cret@db:5432/q api_key=sk_live_1234567890abcdef'
    );
    expect(scrubbed).not.toContain('s3cret');
    expect(scrubbed).not.toContain('sk_live_');
    expect(scrubbed).toContain('[REDACTED]');

    expect(
      normalizeFailure('2026-12-05T10:11:12.123Z 10.0.1.4:5432 req_abc12345 failed HTTP 503')
    ).toBe('<timestamp> <ip> <id> failed HTTP 503');

    const groups = groupFailures([
      {
        source: { id: 'a', name: 'Prod', baseUrl: '/api', agentBaseUrl: '/agent' },
        queue: 'emails',
        state: 'failed',
        job: {
          id: 'j1',
          attempts: 3,
          maxAttempts: 3,
          completedAt: 1000,
          failedReason: 'timeout 10.0.0.1',
        },
        dlq: { job: { id: 'j1' }, enteredAt: 1000, reason: 'timeout', error: 'timeout 10.0.0.1' },
      },
      {
        source: { id: 'a', name: 'Prod', baseUrl: '/api', agentBaseUrl: '/agent' },
        queue: 'emails',
        state: 'failed',
        job: {
          id: 'j2',
          attempts: 3,
          maxAttempts: 3,
          completedAt: 2000,
          failedReason: 'timeout 10.0.0.2',
        },
        dlq: { job: { id: 'j2' }, enteredAt: 2000, reason: 'timeout', error: 'timeout 10.0.0.2' },
      },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      count: 2,
      share: 100,
      firstObservedAt: 1000,
      lastObservedAt: 2000,
      primaryReason: 'timeout',
      attemptPattern: '3/3',
    });
  });
});
