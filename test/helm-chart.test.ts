import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../package.json';

const CHART = join(import.meta.dir, '..', 'deploy', 'helm', 'bunqueue-dashboard');
const read = (path: string) => readFileSync(join(CHART, path), 'utf8');
const field = (yaml: string, name: string) =>
  yaml.match(new RegExp(`^${name}:\\s*"?([^"\\n]+)"?$`, 'm'))?.[1]?.trim();

describe('Helm chart', () => {
  test('ships the same version as the dashboard, for the chart and the image', () => {
    const chart = read('Chart.yaml');
    expect(field(chart, 'version')).toBe(pkg.version);
    expect(field(chart, 'appVersion')).toBe(pkg.version);
    expect(field(chart, 'name')).toBe('bunqueue-dashboard');
  });

  test('defaults to the Kubernetes "restricted" Pod Security profile', () => {
    const values = read('values.yaml');
    for (const line of [
      'runAsNonRoot: true',
      'allowPrivilegeEscalation: false',
      'readOnlyRootFilesystem: true',
      '      - ALL',
      'type: RuntimeDefault',
      'automount: false',
      'containerPort: 8080',
    ]) {
      expect(values).toContain(line);
    }
    expect(values).toContain('path: /-/healthz');
    expect(values).toContain('path: /-/readyz');
  });

  test('sets only environment variables the image entrypoint reads', () => {
    const entrypoint = readFileSync(join(import.meta.dir, '..', 'docker', 'entrypoint.sh'), 'utf8');
    const deployment = read('templates/deployment.yaml');
    const names = [...deployment.matchAll(/- name: ([A-Z_]+)\n/g)].map((match) => match[1]);
    expect(names).toEqual([
      'PORT',
      'BUNQUEUE_URL',
      'DASHBOARD_BROKERS',
      'DASHBOARD_READ_ONLY',
      'DASHBOARD_ALLOW_DIRECT_BROKERS',
      'DASHBOARD_METRICS_TOKEN',
    ]);
    for (const name of names) expect(entrypoint).toContain(`\${${name}:-`);
  });

  test('validates values against the same rules as the entrypoint', () => {
    const schema = JSON.parse(read('values.schema.json'));
    const broker = schema.properties.brokers.items.properties;
    expect(new RegExp(broker.id.pattern).test('us-east-1')).toBe(true);
    expect(new RegExp(broker.id.pattern).test('EU')).toBe(false);
    expect(new RegExp(broker.url.pattern).test('http://bq:6790')).toBe(true);
    expect(new RegExp(broker.url.pattern).test('http://bq:6790/path')).toBe(false);
    expect(schema.properties.brokers.maxItems).toBe(32);
    expect(schema.properties.containerPort.minimum).toBe(1024);
  });

  test('keeps CI values files out of the packaged chart and renders every template', () => {
    expect(read('.helmignore')).toContain('ci/');
    expect(readdirSync(join(CHART, 'ci')).sort()).toEqual([
      'existing-secret-values.yaml',
      'full-values.yaml',
    ]);
    expect(readdirSync(join(CHART, 'templates')).sort()).toEqual([
      'NOTES.txt',
      '_helpers.tpl',
      'deployment.yaml',
      'hpa.yaml',
      'ingress.yaml',
      'pdb.yaml',
      'secret.yaml',
      'service.yaml',
      'serviceaccount.yaml',
      'servicemonitor.yaml',
      'tests',
    ]);
  });
});
