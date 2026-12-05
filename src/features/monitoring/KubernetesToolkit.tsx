import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Field, Input } from '@/components/ui/form';
import { downloadFile } from '@/lib/exportFile';
import {
  calculatePgPoolBudget,
  kubernetesDeploymentYaml,
  kubernetesKedaScaledObjectYaml,
  kubernetesServiceMonitorYaml,
} from './kubernetesTemplates';

export function KubernetesToolkit() {
  const [namespace, setNamespace] = useState('production');
  const [replicas, setReplicas] = useState(3);
  const [poolSize, setPoolSize] = useState(10);
  const [workflowReplicas, setWorkflowReplicas] = useState(2);
  const [workflowPoolSize, setWorkflowPoolSize] = useState(10);
  const [kedaQueue, setKedaQueue] = useState('emails');
  const [kedaWaitingThreshold, setKedaWaitingThreshold] = useState(100);

  const budget = calculatePgPoolBudget(replicas, poolSize, workflowReplicas, workflowPoolSize);
  const k8sInput = { namespace, replicas, poolSize, kedaQueue, kedaWaitingThreshold };
  const deploymentYaml = kubernetesDeploymentYaml(k8sInput);
  const serviceMonitorYaml = kubernetesServiceMonitorYaml(k8sInput);
  const kedaYaml = kubernetesKedaScaledObjectYaml(k8sInput);

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
        <div>
          <h2 className="font-semibold text-fg">
            PostgreSQL 17–19 Active-Active HA connection budget
          </h2>
          <p className="mt-1 text-xs text-muted">
            Every stateless Bunqueue broker pod opens <code className="text-fg">poolSize + 1</code>{' '}
            PostgreSQL connections (pool + 1 dedicated{' '}
            <code className="text-fg">LISTEN/NOTIFY</code> push sync socket). Size{' '}
            <code className="text-fg">max_connections</code> before scaling replicas.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Field label="Broker replicas">
            <Input
              type="number"
              min={1}
              max={100}
              value={String(replicas)}
              onChange={(e) => setReplicas(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
          <Field label="Broker pool size">
            <Input
              type="number"
              min={1}
              max={100}
              value={String(poolSize)}
              onChange={(e) => setPoolSize(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
          <Field label="Workflow replicas">
            <Input
              type="number"
              min={0}
              max={100}
              value={String(workflowReplicas)}
              onChange={(e) => setWorkflowReplicas(Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
          <Field label="Workflow pool size">
            <Input
              type="number"
              min={1}
              max={100}
              value={String(workflowPoolSize)}
              onChange={(e) => setWorkflowPoolSize(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
        </div>

        <dl className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface-2/50 font-mono text-xs md:grid-cols-4 md:divide-y-0">
          <div className="px-3 py-2.5">
            <dt className="text-[0.714rem] uppercase tracking-wider text-faint">Broker pool</dt>
            <dd className="mt-1 text-base font-bold tnum text-cyan">
              {budget.brokerPoolConnections}
            </dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[0.714rem] uppercase tracking-wider text-faint">LISTEN sockets</dt>
            <dd className="mt-1 text-base font-bold tnum text-fg">
              {budget.brokerListenConnections}
            </dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[0.714rem] uppercase tracking-wider text-faint">Total PG conns</dt>
            <dd className="mt-1 text-base font-bold tnum text-accent">{budget.totalConnections}</dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[0.714rem] uppercase tracking-wider text-faint">
              Recommended max_connections
            </dt>
            <dd className="mt-1 text-base font-bold tnum text-success">
              {budget.recommendedMaxConnections}
            </dd>
          </div>
        </dl>

        {budget.totalConnections > 200 && (
          <p className="text-xs text-warning">
            High connection count ({budget.totalConnections}). Ensure PostgreSQL{' '}
            <code>max_connections</code> and shared buffers are sized accordingly; avoid transaction
            poolers on the dedicated <code>LISTEN/NOTIFY</code> session.
          </p>
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
        <h2 className="font-semibold text-fg">Kubernetes HA manifests</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Kubernetes / PG namespace">
            <Input value={namespace} onChange={(e) => setNamespace(e.target.value)} />
          </Field>
          <Field label="KEDA queue name">
            <Input value={kedaQueue} onChange={(e) => setKedaQueue(e.target.value)} />
          </Field>
          <Field label="KEDA waiting threshold">
            <Input
              type="number"
              min={1}
              value={String(kedaWaitingThreshold)}
              onChange={(e) => setKedaWaitingThreshold(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
        </div>

        <YamlBlock
          title="Deployment (Active-Active HA + Drain Probes)"
          filename="bunqueue-deployment.yaml"
          content={deploymentYaml}
        />
        <YamlBlock
          title="Prometheus Operator ServiceMonitor"
          filename="bunqueue-servicemonitor.yaml"
          content={serviceMonitorYaml}
        />
        <YamlBlock
          title="KEDA ScaledObject (Queue backlog autoscaling)"
          filename="bunqueue-keda-scaledobject.yaml"
          content={kedaYaml}
        />
      </section>
    </div>
  );
}

function YamlBlock({
  title,
  filename,
  content,
}: {
  title: string;
  filename: string;
  content: string;
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-xs font-semibold text-fg">{title}</h3>
        <div className="flex items-center gap-2">
          <CopyButton value={content} />
          <Button
            size="sm"
            onClick={() => downloadFile(filename, content, 'application/yaml;charset=utf-8')}
          >
            Download YAML
          </Button>
        </div>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs text-fg">
        <code>{content}</code>
      </pre>
    </section>
  );
}
