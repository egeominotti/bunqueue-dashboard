import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getBaseUrl, useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/form';
import { IconCheck, IconClose, IconCopy } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { downloadFile } from '@/lib/exportFile';
import { prometheusAlertRules, prometheusScrapeConfig } from './configuration';
import { KubernetesToolkit } from './KubernetesToolkit';

export function MonitoringSetup() {
  const baseUrl = useConnectionStore((state) => state.baseUrl);
  const [tab, setTab] = useState<'prometheus' | 'kubernetes'>('prometheus');
  let endpoint = '';
  try {
    const base = new URL(`${getBaseUrl().replace(/\/+$/, '')}/`, window.location.origin);
    endpoint = new URL('prometheus', base).href;
    prometheusScrapeConfig({ url: endpoint });
  } catch {
    endpoint = '';
  }
  return (
    <div className="space-y-6">
      <PageHeader
        title="Monitoring setup"
        description="Connect native Bunqueue telemetry to Prometheus, Alertmanager, and Kubernetes Active-Active HA."
      />
      <div
        role="tablist"
        aria-label="Monitoring setup sections"
        className="flex gap-2 border-b border-line"
      >
        {(
          [
            ['prometheus', 'Prometheus & Alerts'],
            ['kubernetes', 'Kubernetes HA & KEDA'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={
              tab === id
                ? 'border-b-2 border-accent px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
                : 'border-b-2 border-transparent px-4 py-2 font-mono text-xs uppercase tracking-wider text-faint hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
            }
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'kubernetes' ? (
        <KubernetesToolkit />
      ) : (
        <>
          <section className="space-y-3 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
            <h2 className="font-semibold text-fg">Native server integrations</h2>
            <p>
              <Link className="text-accent underline" to="/webhooks">
                Native job events → Webhooks
              </Link>{' '}
              configure Bunqueue server event delivery, independent of the dashboard tab. These are
              job events, not metric threshold rules.
            </p>
            <p>
              <Link className="text-accent underline" to="/alerts">
                Browser rules → Alerts
              </Link>{' '}
              evaluate only while this dashboard has an open tab; they are browser-local rules.
            </p>
            <p>
              Native Prometheus endpoint:{' '}
              {endpoint ? (
                <a
                  className="break-all text-accent underline"
                  href={endpoint}
                  data-native-prometheus
                >
                  {endpoint}
                </a>
              ) : (
                'Unavailable; check the configured server URL.'
              )}{' '}
              This link does not attach dashboard credentials.
            </p>
          </section>
          <ExportEditor key={baseUrl} endpoint={endpoint} />
        </>
      )}
    </div>
  );
}

function ExportEditor({ endpoint }: { endpoint: string }) {
  const [url, setUrl] = useState(endpoint);
  const [jobName, setJobName] = useState('bunqueue');
  const [bearerTokenFile, setBearerTokenFile] = useState(false);
  const errorId = useId();
  let scrape = '';
  let alerts = '';
  let error = '';
  let errorField: 'url' | 'jobName' | null = null;
  try {
    const input = { url, jobName, bearerTokenFile };
    scrape = prometheusScrapeConfig(input);
    alerts = prometheusAlertRules(input);
  } catch (cause) {
    error = cause instanceof Error ? cause.message : 'Invalid monitoring configuration.';
    errorField = /job name/i.test(error) ? 'jobName' : 'url';
  }
  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
      <h2 className="font-semibold text-fg">External metric alerting</h2>
      <p>
        Threshold evaluation and notification delivery require external Prometheus + Alertmanager.
        The dashboard exports configuration; it does not run a monitoring service.
      </p>
      <Field
        label="Prometheus scrape URL"
        hint="Use an HTTP(S) URL reachable from the Prometheus server. The browser proxy or localhost may not be reachable externally; edit this URL for your deployment."
      >
        <Input
          name="scrape-url"
          value={url}
          aria-invalid={errorField === 'url' ? true : undefined}
          aria-describedby={errorField === 'url' ? errorId : undefined}
          onChange={(event) => setUrl(event.target.value)}
        />
      </Field>
      <Field label="Scrape job name" hint="Prometheus adds this job label to the scraped metrics.">
        <Input
          name="scrape-job-name"
          value={jobName}
          aria-invalid={errorField === 'jobName' ? true : undefined}
          aria-describedby={errorField === 'jobName' ? errorId : undefined}
          onChange={(event) => setJobName(event.target.value)}
        />
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={bearerTokenFile}
          onChange={(event) => setBearerTokenFile(event.target.checked)}
        />
        Use bearer token file
      </label>
      <p>
        Native METRICS_AUTH requires a valid AUTH_TOKENS token. If enabled, replace the exported
        bearer_token_file placeholder with a file on the Prometheus host containing that token.
        Server and agent tokens are never included in exports. Configure proxy authentication and
        access roles outside the dashboard; Bunqueue uses bearer tokens, not dashboard roles.
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-danger">
          {error}
        </p>
      ) : (
        <>
          <Export
            title="Prometheus scrape configuration"
            filename="bunqueue-prometheus.yml"
            action="Download scrape config"
            content={scrape}
          />
          <p>
            Merge scrape_configs into Prometheus configuration. Save the rules file and load it
            through Prometheus rule_files; configure Alertmanager routing and receivers separately.
            These server-wide examples need thresholds and durations tuned to your workload.
            Waiting, DLQ and storage metrics are gauges; recent failures use a counter increase.
          </p>
          <Export
            title="Example alert rules"
            filename="bunqueue-alerts.yml"
            action="Download alert rules"
            content={alerts}
          />
        </>
      )}
    </section>
  );
}

function CopyConfigButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    let ok = false;
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch {
        // Fall through to legacy textarea copy path below.
      }
    }
    if (!mounted.current) return;
    if (!ok) {
      const previous = document.activeElement as HTMLElement | null;
      const area = document.createElement('textarea');
      try {
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        area.remove();
        previous?.focus?.();
      }
    }
    if (!mounted.current) return;
    setState(ok ? 'copied' : 'failed');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (mounted.current) setState('idle');
    }, 1500);
  };

  const accessibleLabel =
    state === 'copied'
      ? `Copied ${label}`
      : state === 'failed'
        ? `Copy failed for ${label}`
        : `Copy ${label}`;

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={accessibleLabel}
        title={accessibleLabel}
        className="inline-flex size-[24px] shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {state === 'copied' ? (
          <IconCheck className="size-3.5 text-success" />
        ) : state === 'failed' ? (
          <IconClose className="size-3.5 text-danger" />
        ) : (
          <IconCopy className="size-3.5" />
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {state === 'idle' ? '' : accessibleLabel}
      </span>
    </>
  );
}

function Export({
  title,
  filename,
  action,
  content,
}: {
  title: string;
  filename: string;
  action: string;
  content: string;
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-fg">{title}</h3>
        <div className="flex items-center gap-2">
          <CopyConfigButton value={content} label={title} />
          <Button
            size="sm"
            onClick={() => downloadFile(filename, content, 'application/yaml;charset=utf-8')}
          >
            {action}
          </Button>
        </div>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3 text-xs text-fg">
        <code>{content}</code>
      </pre>
    </section>
  );
}
