import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, Profiler, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { useAlertsStore } from '../src/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { Alerts, RuleForm } from '../src/pages/Alerts';
import { LogsPro } from '../src/pages/control/LogsPro';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
const cleanups: Array<() => void> = [];

function mountHost(renderElement: (host: HTMLElement) => ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  cleanups.push(unmount);
  act(() => root.render(renderElement(host)));
  return { host, unmount };
}

function setControlValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  act(() => {
    const proto =
      el.tagName === 'SELECT'
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    if (el.tagName === 'SELECT') {
      el.dispatchEvent(new window.Event('change', { bubbles: true }));
      return;
    }
    const key = Object.getOwnPropertyNames(el).find((k) => k.startsWith('__reactProps$'));
    const props = key
      ? ((el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key] ?? {})
      : {};
    props.onChange?.({ target: el, currentTarget: el });
  });
}

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

beforeEach(() => {
  ensureDom();
  window.confirm = () => true;
  useConnectionStore.setState({
    profiles: [
      { id: 'a', name: 'Node A', baseUrl: 'http://server-a.test', agentBaseUrl: 'http://a.agent' },
      { id: 'b', name: 'Node B', baseUrl: 'http://server-b.test', agentBaseUrl: 'http://b.agent' },
    ],
    activeProfileId: 'a',
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://a.agent',
    token: 'tok-a',
    agentToken: 'ag-a',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  useAlertsStore.setState({ rules: [] });
  useConnectionStore.setState({
    profiles: [
      {
        id: 'default',
        name: 'Local Bunqueue',
        baseUrl: '/api',
        agentBaseUrl: 'http://localhost:6800',
      },
    ],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch D — LogsPro isolation, queuesSummary discovery & fallback option', () => {
  test('never leaks Server A queue name or frozen rows to Server B and discovers queues via /queues/summary', async () => {
    const requestedUrls: string[] = [];
    let queuesForA = ['alpha-only'];
    const summaryItem = (name: string) => ({
      name,
      paused: false,
      counts: { waiting: 0, prioritized: 0, active: 0, completed: 1, failed: 0, delayed: 0 },
    });
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      const origin = new URL(url).origin;
      requestedUrls.push(url);
      if (url.endsWith('/queues/summary')) {
        return Promise.resolve(
          Response.json(origin === 'http://server-a.test' ? queuesForA.map(summaryItem) : [])
        );
      }
      if (url.includes('/events')) {
        const isA = origin === 'http://server-a.test';
        return Promise.resolve(
          sseResponse([
            `data: ${JSON.stringify({ connected: true })}\n\n`,
            ...(isA
              ? [
                  `event: job:completed\ndata: ${JSON.stringify({ jobId: 'job-from-a', queue: 'alpha-only', timestamp: Date.now() })}\n\n`,
                ]
              : []),
          ])
        );
      }
      return Promise.resolve(Response.json({ ok: true, queues: [], total: 0 }));
    }) as typeof fetch;

    let switchedToB = false;
    let leakedFrozenOnB = false;
    const { host, unmount } = mountHost((container) =>
      createElement(
        MemoryRouter,
        null,
        createElement(
          Profiler,
          {
            id: 'logs',
            onRender: () => {
              if (switchedToB && container.textContent?.includes('job-from-a')) {
                leakedFrozenOnB = true;
              }
            },
          },
          createElement(LogsPro)
        )
      )
    );
    await settle(15);

    expect(requestedUrls.some((u) => u.endsWith('/queues/summary'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/dashboard/queues'))).toBe(false);

    const select = host.querySelector<HTMLSelectElement>('select[name="activity-queue-filter"]')!;
    setControlValue(select, 'alpha-only');
    await settle(170);
    expect(host.textContent).toContain('job-from-a');

    // Pause on Server A.
    const pauseBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Pause')
    )!;
    act(() => pauseBtn.click());
    expect(host.textContent).toContain('Resume');

    // Now switch to Server B — must NOT leak alpha-only into Server B SSE URL or flash job-from-a.
    switchedToB = true;
    act(() => useConnectionStore.getState().activateProfile('b'));
    await settle(25);
    expect(
      requestedUrls.some((u) => u.startsWith('http://server-b.test/events/queues/alpha-only'))
    ).toBe(false);
    expect(requestedUrls.some((u) => u === 'http://server-b.test/events')).toBe(true);
    expect(leakedFrozenOnB).toBe(false);
    expect(select.value).toBe('__all__');

    // Switch back to A where alpha-only was removed after selection — fallback <option> keeps select honest.
    switchedToB = false;
    act(() => useConnectionStore.getState().activateProfile('a'));
    await settle(15);
    setControlValue(select, 'alpha-only');
    queuesForA = [];
    // Trigger re-render with updated empty summary by simulating a new poll via visibilitychange.
    act(() => {
      document.dispatchEvent(new window.Event('visibilitychange'));
    });
    await settle(15);
    const optValues = [...select.querySelectorAll('option')].map((o) => o.value);
    expect(optValues).toContain('alpha-only');
    expect(select.value).toBe('alpha-only');
    unmount();
  });
});

describe('Batch D — Alerts RuleForm fixes, Toggle a11y & rules pagination', () => {
  test('RuleForm sets noValidate, clears queue display for p99_latency, and resets submit lock on all 5 inputs', () => {
    const added: Array<{ threshold: number; metric: string; operator: string; queue: string }> = [];
    const { host, unmount } = mountHost(() =>
      createElement(RuleForm, {
        onAdd: (rule) => {
          added.push(rule);
          return { ok: true };
        },
      })
    );
    const form = host.querySelector('form')!;
    expect(form.noValidate).toBe(true);

    const nameInput = host.querySelector<HTMLInputElement>('input[name="alert-rule-name"]')!;
    const metricSelect = host.querySelector<HTMLSelectElement>('select[name="alert-rule-metric"]')!;
    const opSelect = host.querySelector<HTMLSelectElement>('select[name="alert-rule-operator"]')!;
    const thresholdInput = host.querySelector<HTMLInputElement>(
      'input[name="alert-rule-threshold"]'
    )!;
    const queueInput = host.querySelector<HTMLInputElement>('input[name="alert-rule-queue"]')!;
    const submitBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Save rule')
    )!;

    setControlValue(nameInput, 'Waiting high');
    setControlValue(metricSelect, 'waiting');
    setControlValue(thresholdInput, '10');
    setControlValue(queueInput, 'orders');

    // Switching to p99_latency must display empty string so "Global" placeholder shows honestly.
    setControlValue(metricSelect, 'p99_latency');
    expect(queueInput.value).toBe('');
    expect(queueInput.disabled).toBe(true);

    setControlValue(metricSelect, 'waiting');
    expect(queueInput.value).toBe('orders');

    // Submit once, then edit threshold/operator/queue/metric — each must unlock submit via onEdit().
    act(() => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    expect(added).toHaveLength(1);

    setControlValue(thresholdInput, '20');
    act(() => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    expect(added).toHaveLength(2);

    setControlValue(opSelect, '>');
    act(() => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    expect(added).toHaveLength(3);

    setControlValue(queueInput, 'emails');
    act(() => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    expect(added).toHaveLength(4);

    setControlValue(metricSelect, 'dlq');
    act(() => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    expect(added).toHaveLength(5);
    unmount();
  });

  test('Alerts names each Toggle with the rule name and paginates Alert Rules at 25 per page', () => {
    useAlertsStore.setState({
      rules: Array.from({ length: 30 }, (_, index) => ({
        id: `r-${index}`,
        name: `Rule ${index + 1}`,
        metric: 'waiting' as const,
        operator: '>=' as const,
        threshold: 5,
        queue: '',
        channel: 'email' as const,
        enabled: true,
      })),
    });
    const { host, unmount } = mountHost(() => createElement(Alerts));

    expect(
      host.querySelector('button[role="switch"][aria-label="Enable rule Rule 1"]')
    ).not.toBeNull();
    expect(host.querySelector('button[role="switch"][aria-label="Enabled"]')).toBeNull();

    const rowsPage1 = host.querySelectorAll('tbody tr');
    expect(rowsPage1).toHaveLength(25);
    expect(host.textContent).toContain('1–25 of 30 rules');

    const nextBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Next'
    )!;
    act(() => nextBtn.click());
    expect(host.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(host.textContent).toContain('Rule 30');
    unmount();
  });
});
