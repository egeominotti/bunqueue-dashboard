import { Route, Routes } from 'react-router-dom';
import { ConfigLoadError } from '../src/pages/control/queue/ConfigForms';
import { isNonNegativeWhole } from '../src/pages/control/queue/configModel';
import { LimitsCards } from '../src/pages/control/queue/LimitsCards';
import { isPositiveWhole } from '../src/pages/control/queue/queueActionModel';
import { stripVolatileQueueDetail } from '../src/pages/control/queue/queueDiscovery';
import { QUEUE_DETAIL_RECENT_STATES } from '../src/pages/control/queueDetail/model';
import { useQueueDepth } from '../src/pages/control/queueDetail/useQueueDepth';
import { QueueDetailPro } from '../src/pages/control/QueueDetailPro';
import { QueuesOverview } from '../src/pages/control/QueuesOverview';
import { renderHook } from './domSetup';
import * as H from './queue-control-audit.helpers';

const { act, createElement, describe, expect, json, render, settle, test, useConnectionStore } = H;
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;
const realPerfNow = performance.now.bind(performance);
H.installTestHooks();

H.beforeEach(() => {
  useConnectionStore.setState({
    activeProfileId: 'a',
    baseUrl: 'http://srv-a.test',
    agentBaseUrl: 'http://agent-a.test',
    refreshMs: 60_000,
  });
});

H.afterEach(() => {
  globalThis.setInterval = realSetInterval;
  globalThis.clearInterval = realClearInterval;
  performance.now = realPerfNow;
  useConnectionStore.setState({
    activeProfileId: 'default',
    agentBaseUrl: 'http://localhost:6800',
  });
});

const mountDetail = (path: string) =>
  render(
    createElement(
      H.MemoryRouter,
      { initialEntries: [path] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/queues/:name', element: createElement(QueueDetailPro) })
      )
    )
  );

function setNum(host: HTMLElement, name: string, value: string): HTMLInputElement {
  const el = host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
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
  return el;
}

const submitForm = (host: HTMLElement) =>
  act(() => {
    host
      .querySelector('form')
      ?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });

describe('Batch E — useQueueDepth & QueueDetailPro', () => {
  test('B1/B7/P1/P3: paused depth, clock-gap reset, steady ref stability, volatile strip', () => {
    const ticks: Array<() => void> = [];
    globalThis.setInterval = ((fn: TimerHandler) => {
      ticks.push(fn as () => void);
      return ticks.length as unknown as ReturnType<typeof setInterval>;
    }) as typeof setInterval;
    globalThis.clearInterval = (() => undefined) as typeof clearInterval;
    let now = 1000;
    performance.now = () => now;
    const hook = renderHook(
      ({ counts }: { counts: { waiting?: number; paused?: number } }) =>
        useQueueDepth('orders', counts),
      { counts: { waiting: 10, paused: 0 } }
    );
    try {
      act(() => ticks.at(-1)?.());
      now += 2000;
      hook.rerender({ counts: { waiting: 0, paused: 10 } });
      act(() => ticks.at(-1)?.());
      expect(hook.result.current.depth).toEqual([10, 10]);
      expect(hook.result.current.trend.draining).toBe(false);
      now += 10_000;
      hook.rerender({ counts: { waiting: 2, paused: 0 } });
      act(() => ticks.at(-1)?.());
      expect(hook.result.current.depth).toEqual([2]);
      for (let i = 0; i < 40; i++) {
        now += 2000;
        act(() => ticks.at(-1)?.());
      }
      const steadyRef = hook.result.current.depth;
      expect(steadyRef).toHaveLength(40);
      now += 2000;
      act(() => ticks.at(-1)?.());
      expect(hook.result.current.depth).toBe(steadyRef);
    } finally {
      hook.unmount();
    }
    const stripped = stripVolatileQueueDetail(H.queueDetail('orders'));
    expect('timestamp' in stripped || 'dlqPreview' in stripped).toBe(false);
    expect(isNonNegativeWhole(0) && !isNonNegativeWhole('-1')).toBe(true);
    expect(isPositiveWhole('5') && !isPositiveWhole('0')).toBe(true);
  });

  test('B2/B11/P2: parallel fetch, paused recent state, fail-closed malformed detail & config, 30s configs', async () => {
    expect(QUEUE_DETAIL_RECENT_STATES).toContain('paused');
    const firstSummary = H.deferred<Response>();
    const requested: string[] = [];
    let configCalls = 0;
    let detailCalls = 0;
    useConnectionStore.setState({ refreshMs: 25 });
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.endsWith('/queues/summary')) {
        return detailCalls === 0
          ? firstSummary.promise
          : Promise.resolve(json([H.queueSummaryEntry('orders')]));
      }
      if (url.includes('/dashboard/queues/orders')) {
        detailCalls += 1;
        return Promise.resolve(json(H.queueDetail('orders')));
      }
      if (url.includes('/jobs/list')) return Promise.resolve(json({ ok: true, jobs: [] }));
      if (url.endsWith('/stall-config') || url.endsWith('/dlq-config'))
        return Promise.resolve(json({ ok: true, config: { invalid: true }, c: ++configCalls }));
      return Promise.resolve(json({ ok: false }, 500));
    }) as typeof fetch;

    const view = mountDetail('/queues/orders');
    await settle(5);
    expect(requested.some((u) => u.includes('/dashboard/queues/orders'))).toBe(true);
    expect(requested.some((u) => u.includes('/jobs/list') && u.includes('paused'))).toBe(true);
    firstSummary.resolve(json([H.queueSummaryEntry('orders')]));
    await settle(75);
    expect(detailCalls).toBeGreaterThanOrEqual(2);
    expect(configCalls).toBe(2);
    expect(view.host.textContent).toContain("Couldn't load this queue's config");
    expect(view.host.textContent).toContain('waiting-children + paused');
    view.unmount();

    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/queues/summary'))
        return Promise.resolve(json([H.queueSummaryEntry('orders')]));
      return Promise.resolve(
        json(url.includes('/dashboard/queues/orders') ? { ok: true } : { ok: true, jobs: [] })
      );
    }) as typeof fetch;
    const bad = mountDetail('/queues/orders');
    await settle(20);
    expect(bad.host.textContent).toContain('Malformed queue detail response for "orders"');
    expect(bad.host.textContent).not.toContain('Queue not found');
    bad.unmount();

    let invalidFetches = 0;
    globalThis.fetch = (() => Promise.resolve(json((++invalidFetches, [])))) as typeof fetch;
    const inv = mountDetail('/queues/bad%20name');
    await settle(15);
    expect(invalidFetches).toBe(0);
    expect(inv.host.textContent).toContain('Queue not found');
    inv.unmount();
  });
});

describe('Batch E — QueuesOverview, QueueControl & ConfigForms', () => {
  test('B8/B9/B12/P4: signal abort, pagination self-correct & reset, named row buttons, collator sort', async () => {
    let list = Array.from({ length: 20 }, (_, i) => ({
      ...H.queueSummaryEntry(`q-${String(i).padStart(2, '0')}`),
      counts: { waiting: i % 2, prioritized: 0, active: 0, completed: 0, failed: 0, delayed: 0 },
    }));
    let lastSignal: AbortSignal | undefined;
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      lastSignal = init?.signal ?? undefined;
      return Promise.resolve(json(list));
    }) as typeof fetch;

    const view = render(createElement(H.MemoryRouter, null, createElement(QueuesOverview)));
    await settle(20);
    expect(view.host.querySelector('button[aria-label="Pause queue q-00"]')).not.toBeNull();
    const waitHeader = [...view.host.querySelectorAll('th button')].find(
      (b) => b.textContent?.trim() === 'Waiting'
    );
    act(() => waitHeader?.click());
    expect(
      [...view.host.querySelectorAll('tbody a')].slice(0, 2).map((a) => a.textContent)
    ).toEqual(['q-01', 'q-03']);
    act(() => waitHeader?.click());
    act(() => waitHeader?.click());

    const next = () =>
      [...view.host.querySelectorAll('button')].find((b) => b.textContent === 'Next');
    act(() => next()?.click());
    expect(view.host.textContent).toContain('2 / 2');
    const firstSignal = lastSignal!;
    list = [H.queueSummaryEntry('q-00')];
    act(() => useConnectionStore.setState({ refreshMs: 15 }));
    await settle(35);
    list = Array.from({ length: 20 }, (_, i) =>
      H.queueSummaryEntry(`q-${String(i).padStart(2, '0')}`)
    );
    await settle(35);
    expect(view.host.textContent).toContain('1 / 2');

    act(() => next()?.click());
    act(() => useConnectionStore.setState({ baseUrl: 'http://srv-b.test', refreshMs: 60_000 }));
    expect(firstSignal.aborted).toBe(true);
    await settle(20);
    expect(view.host.textContent).toContain('1 / 2');
    view.unmount();
  });

  test('B4/P2/B12: QueueControl retarget safety, 30s configs, form submit & aria-invalid', async () => {
    const srvBPaths: string[] = [];
    let configCalls = 0;
    let posts = 0;
    useConnectionStore.setState({ refreshMs: 25 });
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === 'PUT') return Promise.resolve(json({ ok: true, n: ++posts }));
      if (url.hostname === 'srv-b.test') {
        srvBPaths.push(url.pathname);
        if (url.pathname === '/dashboard/queues') return new Promise<Response>(() => undefined);
      }
      if (url.pathname === '/dashboard/queues')
        return Promise.resolve(json(H.queuePage(['only-a'])));
      if (url.pathname === '/dashboard/queues/only-a')
        return Promise.resolve(json(H.queueDetail('only-a')));
      if (url.pathname.endsWith('/stall-config'))
        return Promise.resolve(json({ ok: true, config: H.stallConfig, c: ++configCalls }));
      if (url.pathname.endsWith('/dlq-config'))
        return Promise.resolve(json({ ok: true, config: H.dlqConfig, c: ++configCalls }));
      return Promise.resolve(
        json({
          ok: true,
          limits: { rateLimit: null, concurrency: null, rateLimitTtl: -2, maxed: false },
        })
      );
    }) as typeof fetch;

    const view = H.renderControl();
    await settle(65);
    expect(configCalls).toBe(2);
    act(() => useConnectionStore.setState({ baseUrl: 'http://srv-b.test' }));
    await settle(30);
    expect(srvBPaths).toEqual(['/dashboard/queues']);
    view.unmount();

    const stall = render(
      createElement(H.StallForm, { queue: 'q', config: H.stallConfig, onSaved: () => {} })
    );
    submitForm(stall.host);
    await settle(10);
    expect(posts).toBe(1);
    expect(setNum(stall.host, 'stall-interval-ms', '-1').getAttribute('aria-invalid')).toBe('true');
    stall.unmount();

    const dlq = render(
      createElement(H.DlqConfigForm, {
        queue: 'q',
        config: { ...H.dlqConfig, autoRetry: true },
        onSaved: () => {},
      })
    );
    submitForm(dlq.host);
    await settle(10);
    expect(posts).toBe(1);
    expect(setNum(dlq.host, 'dlq-max-auto-retries', '1.5').getAttribute('aria-invalid')).toBe(
      'true'
    );
    dlq.unmount();

    const limits = render(createElement(LimitsCards, { queue: 'q', busy: false, run: () => {} }));
    expect(setNum(limits.host, 'rate-limit', '0').getAttribute('aria-invalid')).toBe('true');
    expect(setNum(limits.host, 'concurrency', '-2').getAttribute('aria-invalid')).toBe('true');
    limits.unmount();
    expect(
      render(createElement(ConfigLoadError, { title: 'Test', onRetry: () => {} })).host.textContent
    ).toContain('Test');
  });
});
