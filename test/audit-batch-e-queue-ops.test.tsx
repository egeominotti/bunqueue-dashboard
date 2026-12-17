import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { QueueOperationsRepository } from '../src/features/queue-operations/application/QueueOperationsRepository';
import { parseMetrics } from '../src/features/queue-operations/infrastructure/bqQueueOperationsRepository';
import {
  groupPageRange,
  groupValidationErrors,
  optionalBoundedInteger,
  parseGroupInputs,
  positiveInteger,
  validGroupId,
} from '../src/features/queue-operations/ui/queueGroupModel';
import { QueueOperationsPanel } from '../src/features/queue-operations/ui/QueueOperationsPanel';
import { ensureDom, settle } from './domSetup';
import { repositoryOf } from './queue-operations-ui.repository';

const mounted = new Set<() => void>();
let origConfirm: typeof window.confirm;
let origConn: ReturnType<typeof useConnectionStore.getState>;

function renderPanel(props: Parameters<typeof QueueOperationsPanel>[0]) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const el = (p: Parameters<typeof QueueOperationsPanel>[0]) =>
    createElement(MemoryRouter, null, createElement(QueueOperationsPanel, p));
  act(() => root.render(el(props)));
  const unmount = () => {
    if (!mounted.delete(unmount)) return;
    act(() => root.unmount());
    host.remove();
  };
  mounted.add(unmount);
  return {
    host,
    unmount,
    rerender: (next: Parameters<typeof QueueOperationsPanel>[0]) =>
      act(() => root.render(el(next))),
  };
}

function setField(el: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      el,
      value
    );
    const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'));
    const props = key
      ? ((el as unknown as Record<string, unknown>)[key] as { onChange?: (e: unknown) => void })
      : null;
    props?.onChange?.({ target: el, currentTarget: el });
  });
}

function byLabel(host: HTMLElement, text: string): HTMLInputElement {
  const label = [...host.querySelectorAll('label')].find((l) => l.textContent?.trim() === text);
  const id = label?.getAttribute('for');
  const el = id ? document.getElementById(id) : null;
  if (!(el instanceof window.HTMLInputElement)) throw new Error(`Missing input for ${text}`);
  return el;
}

function button(host: HTMLElement, text: string): HTMLButtonElement {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!btn) throw new Error(`Missing button ${text}`);
  return btn;
}

const byName = (host: HTMLElement, name: string) =>
  host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

function submitForm(el: HTMLElement) {
  const form = el.closest('form');
  expect(form).not.toBeNull();
  act(() => {
    form?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  ensureDom();
  origConn = useConnectionStore.getState();
  useConnectionStore.setState({
    baseUrl: 'http://srv-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: '',
    agentToken: '',
  });
  origConfirm = window.confirm;
  window.confirm = () => true;
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  window.confirm = origConfirm;
  useConnectionStore.setState(origConn, true);
});

describe('Batch E — Queue Operations fixes', () => {
  test('B5: parseMetrics accepts 20160 and 100001 buckets, rejects 100002', () => {
    const payload = (length: number) => ({
      ok: true,
      metrics: {
        meta: { count: length, prevTS: 60_000, prevCount: 1 },
        data: Array.from({ length }, () => 1),
        count: length,
      },
    });
    expect(parseMetrics(payload(20_160)).data).toHaveLength(20_160);
    expect(parseMetrics(payload(100_001)).data).toHaveLength(100_001);
    expect(() => parseMetrics(payload(100_002))).toThrow('Malformed Queue metrics response');
    expect(validGroupId('') === null && validGroupId('a\0b') === null).toBe(true);
    expect(validGroupId('tenant-1')).toBe('tenant-1');
    expect(positiveInteger('') === null && positiveInteger('0') === null).toBe(true);
    expect(positiveInteger('5')).toBe(5);
    expect(optionalBoundedInteger('', 0, 10)).toBeUndefined();
    expect(optionalBoundedInteger('11', 0, 10)).toBeNull();
    expect(groupPageRange('0', '100')).toBeNull();
    expect(groupPageRange('0', '99')).toEqual({ start: 0, end: 99 });
    const invalidParsed = parseGroupInputs({
      groupId: '',
      maxJobs: '1000001',
      maxCount: '0',
      start: '10',
      end: '5',
      rateMax: '0',
      duration: '1000',
      concurrency: '0',
      concurrencyTtl: '0',
    });
    expect(invalidParsed.readValid).toBe(false);
    expect(invalidParsed.concurrencyValid).toBe(false);
    expect(groupValidationErrors(invalidParsed)).toHaveLength(6);
  });

  test('B3: per-queue lock avoids cross-queue deadlock and non-mutating reads abort on switch', async () => {
    let signalA: AbortSignal | undefined;
    let metricsB = 0;
    const base = repositoryOf([]);
    const repo: QueueOperationsRepository = {
      ...base,
      metrics: (queue, type, start, end, signal) => {
        if (queue === 'queue-a') {
          signalA = signal;
          return new Promise(() => undefined);
        }
        metricsB += 1;
        return base.metrics(queue, type, start, end, signal);
      },
    };
    const view = renderPanel({ queue: 'queue-a', repository: repo });
    await settle(10);
    act(() => button(view.host, 'Read metrics').click());
    expect(signalA).toBeDefined();
    expect(signalA?.aborted).toBe(false);

    view.rerender({ queue: 'queue-b', repository: repo });
    await settle(10);
    expect(signalA?.aborted).toBe(true);
    act(() => button(view.host, 'Read metrics').click());
    await settle(10);
    expect(metricsB).toBe(1);
    expect(view.host.textContent).toContain('Total terminal: 9');
  });

  test('B6: maxJobs/maxCount cap at 1000000 and mutation succeeds even if readback fails', async () => {
    let failRead = false;
    let applied = 0;
    const base = repositoryOf([]);
    const repo: QueueOperationsRepository = {
      ...base,
      group: (...args) =>
        failRead ? Promise.reject(new Error('read timeout')) : base.group(...args),
    };
    const view = renderPanel({
      queue: 'orders',
      repository: repo,
      onApplied: () => {
        applied += 1;
      },
    });
    await settle(10);

    const maxJobsInput = byLabel(view.host, 'TTL maxJobs');
    const maxCountInput = byLabel(view.host, 'Groups maxCount');
    expect(maxJobsInput.getAttribute('max')).toBe('1000000');
    expect(maxCountInput.getAttribute('max')).toBe('1000000');
    setField(maxJobsInput, '1000001');
    expect(maxJobsInput.getAttribute('aria-invalid')).toBe('true');
    expect(button(view.host, 'Read group').disabled).toBe(true);
    setField(maxJobsInput, '');
    setField(maxCountInput, '1000001');
    expect(maxCountInput.getAttribute('aria-invalid')).toBe('true');
    expect(button(view.host, 'Read group').disabled).toBe(true);
    setField(maxCountInput, '100');

    act(() => button(view.host, 'Read group').click());
    await settle(10);
    expect(button(view.host, 'Resume group').disabled).toBe(true);

    failRead = true;
    act(() => button(view.host, 'Pause group').click());
    await settle(10);
    expect(applied).toBe(1);
    expect(button(view.host, 'Resume group').disabled).toBe(false);
    expect(button(view.host, 'Pause group').disabled).toBe(false);
    expect(view.host.textContent).toContain('Group updated; readback failed: read timeout');
  });

  test('B10: limitsState hides on agent retarget and invalid maxJobs aborts/supersedes in-flight read', async () => {
    type Limits = Awaited<ReturnType<QueueOperationsRepository['limits']>>;
    let resolveSlow!: (v: Limits) => void;
    let slowSignal: AbortSignal | undefined;
    let call = 0;
    const base = repositoryOf([]);
    const repo: QueueOperationsRepository = {
      ...base,
      limits: (queue, maxJobs, signal) => {
        call += 1;
        if (call === 1) return base.limits(queue, maxJobs, signal);
        slowSignal = signal;
        return new Promise<Limits>((resolve) => {
          resolveSlow = resolve;
        });
      },
    };
    const view = renderPanel({ queue: 'orders', repository: repo, refreshKey: 0 });
    await settle(10);
    expect(view.host.textContent).toContain('12 / 1000 ms');

    act(() => {
      flushSync(() => useConnectionStore.setState({ agentBaseUrl: 'http://agent-b.test' }));
      expect(view.host.textContent).not.toContain('12 / 1000 ms');
    });
    expect(slowSignal?.aborted).toBe(false);

    setField(byName(view.host, 'queue-sdk-max-jobs'), '-5');
    view.rerender({ queue: 'orders', repository: repo, refreshKey: 1 });
    await settle(5);
    expect(slowSignal?.aborted).toBe(true);
    expect(view.host.textContent).toContain('maxJobs must be a whole number');

    await act(async () => {
      resolveSlow({
        rateLimit: { max: 99, duration: 1000 },
        concurrency: 9,
        rateLimitTtl: 0,
        maxed: false,
      });
      await Promise.resolve();
    });
    expect(view.host.textContent).toContain('maxJobs must be a whole number');
    expect(view.host.textContent).not.toContain('99 / 1000 ms');
  });

  test('B12: dedup and telemetry forms submit cleanly; invalid retention shows alert and clears receipt', async () => {
    const calls: string[] = [];
    const view = renderPanel({ queue: 'orders', repository: repositoryOf(calls) });
    await settle(10);

    const dedupInput = byName(view.host, 'queue-sdk-deduplication-id');
    setField(dedupInput, 'key:1');
    submitForm(dedupInput);
    await settle(10);
    expect(calls).toContain('dedup:orders:key:1');
    expect(calls.some((c) => c.startsWith('remove:'))).toBe(false);

    submitForm(byName(view.host, 'queue-sdk-metric-start'));
    await settle(10);
    expect(calls).toContain('metrics:orders:completed:0:29');

    const retention = byName(view.host, 'queue-sdk-event-retention');
    submitForm(retention);
    await settle(10);
    expect(view.host.textContent).toContain('3 lifecycle events removed.');

    setField(retention, '-1');
    expect(retention.getAttribute('aria-invalid')).toBe('true');
    expect(view.host.textContent).not.toContain('3 lifecycle events removed.');
    const alerts = [...view.host.querySelectorAll('[role="alert"]')].map((el) => el.textContent);
    expect(alerts.some((text) => text?.includes('0 to 1000000'))).toBe(true);
  });
});
