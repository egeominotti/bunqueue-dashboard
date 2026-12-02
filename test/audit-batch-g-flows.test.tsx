import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { FlowOperationsRepository } from '../src/features/flows/application/FlowOperationsRepository';
import { readRecentFlows, recentFlowsStorageKey } from '../src/features/flows/domain/recentFlows';
import { bqFlowOperationsRepository } from '../src/features/flows/infrastructure/bqFlowOperationsRepository';
import { FlowCanvas } from '../src/features/flows/ui/FlowCanvas';
import { FlowCreator } from '../src/features/flows/ui/FlowCreator';
import { FlowDependencyConsole } from '../src/features/flows/ui/FlowDependencyConsole';
import { FlowJobToolkit } from '../src/features/flows/ui/FlowJobToolkit';
import { FlowJson } from '../src/features/flows/ui/FlowJson';
import { FlowPage } from '../src/features/flows/ui/FlowPage';
import { FlowParentResults } from '../src/features/flows/ui/FlowParentResults';
import { FlowTreeReader } from '../src/features/flows/ui/FlowTreeReader';
import { FlowWorkspace } from '../src/features/flows/ui/FlowWorkspace';
import { layoutDag } from '../src/lib/flowLayout';
import {
  button,
  change,
  click,
  installStableFixHooks,
  json,
  render,
  settle,
  waitFor,
} from './control-pages-stable-fixes.helpers';

installStableFixHooks();
const realFetch = globalThis.fetch;
const realConfirm = window.confirm;

beforeEach(() => {
  localStorage.clear();
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
  window.confirm = () => true;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  localStorage.clear();
});

const stubRepo = (overrides: Partial<FlowOperationsRepository>): FlowOperationsRepository => ({
  create: async () => ({}),
  getFlow: async () => ({}),
  inspect: async () => ({}),
  getParentResult: async () => ({}),
  getParentResults: async () => ({}),
  waitUntilFinished: async () => ({}),
  mutate: async () => ({}),
  ...overrides,
});

function setTextarea(el: HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set?.call(
      el,
      value
    );
    const key = Object.getOwnPropertyNames(el).find((name) => name.startsWith('__reactProps$'));
    const props = key
      ? ((el as unknown as Record<string, unknown>)[key] as { onChange?: (e: unknown) => void })
      : undefined;
    props?.onChange?.({ target: el, currentTarget: el });
  });
}

const jobRow = (id: string, parentId: string | null, childrenIds: string[] = []) => ({
  id,
  queue: 'q',
  state: 'waiting',
  parentId,
  childrenIds,
  dependsOn: [],
});

describe('Batch G Section 7 — Flows bugs & perf', () => {
  test('FlowCreator and bqFlowOperationsRepository reject operation hijack and dot path segments', async () => {
    let createCalls = 0;
    const repo = stubRepo({ create: async () => (++createCalls, { ok: true }) });
    const view = render(createElement(FlowCreator, { repository: repo, onOpen: () => {} }));
    setTextarea(
      view.host.querySelector('textarea[aria-label="Flow definition JSON"]') as HTMLTextAreaElement,
      JSON.stringify({ operation: 'addTree', flow: {} })
    );
    click(button(view.host, 'Run add'));
    await settle(5);
    expect(createCalls).toBe(0);
    expect(view.host.querySelector('[role="alert"]')?.textContent).toContain('operation');
    view.unmount();

    expect(() =>
      bqFlowOperationsRepository.create('add', { operation: 'addTree', flow: {} })
    ).toThrow();
    expect(() =>
      bqFlowOperationsRepository.inspect({ id: '..', queueName: 'q' }, 'getState')
    ).toThrow();
    expect(() =>
      bqFlowOperationsRepository.waitUntilFinished({ id: '.', queueName: 'q' }, 1000)
    ).toThrow();
    expect(() =>
      bqFlowOperationsRepository.mutate({ id: '..', queueName: 'q' }, 'promote')
    ).toThrow();
  });

  test('FlowDependencyConsole forwards AbortSignal and FlowJobToolkit hides JSON for removeDeduplicationKey', async () => {
    let receivedSignal: AbortSignal | undefined;
    const mutated: Array<{ op: string; payload: unknown }> = [];
    const repo = stubRepo({
      inspect: async (_t, _op, signal) => {
        receivedSignal = signal;
        return new Promise(() => {});
      },
      mutate: async (_t, op, payload) => {
        mutated.push({ op, payload });
        return { ok: true };
      },
    });
    const dc = render(
      createElement(FlowDependencyConsole, {
        repository: repo,
        initialTarget: { id: 'job-1', queueName: 'q' },
      })
    );
    click(button(dc.host, 'getDependencies'));
    await settle(5);
    expect(receivedSignal?.aborted).toBe(false);
    dc.unmount();
    expect(receivedSignal?.aborted).toBe(true);

    const tk = render(
      createElement(FlowJobToolkit, {
        repository: repo,
        initialTarget: { id: 'job-1', queueName: 'q' },
      })
    );
    setTextarea(
      tk.host.querySelector('textarea[aria-label="Flow Job mutation JSON"]') as HTMLTextAreaElement,
      '{broken'
    );
    change(
      tk.host.querySelector('select[aria-label="Flow Job mutation"]') as Element,
      'removeDeduplicationKey'
    );
    await settle(5);
    expect(Boolean(tk.host.querySelector('textarea[aria-label="Flow Job mutation JSON"]'))).toBe(
      false
    );
    click(button(tk.host, 'Apply mutation'));
    await settle(5);
    expect(mutated).toEqual([{ op: 'removeDeduplicationKey', payload: undefined }]);
    tk.unmount();
  });

  test('readRecentFlows deduplicates roots and drops invalid IDs', () => {
    localStorage.setItem(
      recentFlowsStorageKey('http://server-a.test'),
      JSON.stringify([
        { root: 'valid-1', nodes: 3, at: 10 },
        { root: 'valid-1', nodes: 4, at: 20 },
        { root: 'bad id with space', nodes: 3, at: 30 },
        { root: '..', nodes: 3, at: 40 },
        { root: 'valid-2', nodes: 2, at: 50 },
      ])
    );
    expect(readRecentFlows('http://server-a.test', true).map((r) => r.root)).toEqual([
      'valid-1',
      'valid-2',
    ]);
  });

  test('useFlowExplorer avoids duplicate load from create mode, surfaces non-opaque openRecent, retries last seed, and isolates recentRef across targets', async () => {
    const calls: string[] = [];
    let createdId = 'root-1';
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === '/flows/create' && init?.method === 'POST') {
        return Promise.resolve(json({ ok: true, result: { root: { id: createdId } } }));
      }
      const id = decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
      calls.push(`${url.hostname}:${id}`);
      if (url.hostname === 'server-a.test' && id === 'root-1')
        return Promise.resolve(json({ ok: true, job: jobRow('root-1', null, ['child-1']) }));
      if (url.hostname === 'server-a.test' && id === 'child-1')
        return Promise.resolve(json({ ok: true, job: jobRow('child-1', 'root-1') }));
      if (id === 'root-b')
        return Promise.resolve(json({ ok: true, job: jobRow('root-b', null, ['child-b']) }));
      if (id === 'child-b')
        return Promise.resolve(json({ ok: true, job: jobRow('child-b', 'root-b') }));
      return Promise.resolve(json({ ok: false, error: 'not found' }, 404));
    }) as typeof fetch;

    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/flows?root=root-1&mode=create'] },
        createElement(FlowPage)
      )
    );
    await settle(15);
    click(button(view.host, 'Run add'));
    await waitFor(() => view.host.textContent?.includes('Open created flow') === true);
    calls.length = 0;
    click(button(view.host, 'Open created flow'));
    await waitFor(() => view.host.textContent?.includes('child-1') === true);
    expect(calls.filter((c) => c === 'server-a.test:root-1')).toHaveLength(1);

    // Target switch to server-b must not copy server-a's recent flows into server-b
    act(() => useConnectionStore.setState({ baseUrl: 'http://server-b.test' }));
    await settle(5);
    const input = view.host.querySelector<HTMLInputElement>('input');
    change(input as Element, 'root-b');
    act(() =>
      view.host
        .querySelector('form')
        ?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    );
    await waitFor(() => view.host.textContent?.includes('child-b') === true);
    expect(readRecentFlows('http://server-b.test', true).map((r) => r.root)).toEqual(['root-b']);

    // Invalid submit then Retry retries the invalid seed, not root-b
    change(view.host.querySelector('input') as Element, 'bad id/1');
    act(() =>
      view.host
        .querySelector('form')
        ?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    );
    await settle(10);
    calls.length = 0;
    click(button(view.host, 'Retry'));
    await settle(10);
    expect(calls).toEqual([]);
    expect(view.host.textContent).toContain('Job ID:');

    // Non-opaque openRecent from create mode switches to explore and renders error
    createdId = 'bad id with space';
    click(button(view.host, 'create'));
    await settle(5);
    click(button(view.host, 'Run add'));
    await waitFor(() => view.host.textContent?.includes('Open created flow') === true);
    click(button(view.host, 'Open created flow'));
    await waitFor(() => view.host.textContent?.includes('Job ID:') === true);
    view.unmount();
  });

  test('FlowCanvas renders self-loop outside node bounding box and memoizes Flow components', () => {
    const graph = {
      jobs: new Map([['self', { ...jobRow('self', null), dependsOn: ['self'] } as never]]),
      edges: [{ from: 'self', to: 'self', kind: 'depends' as const }],
      truncated: false,
      failed: 0,
      failures: new Map<string, string>(),
      issues: [],
      policyNotes: [],
      cycle: ['self', 'self'],
      limitations: [],
    };
    const layout = layoutDag(['self'], graph.edges);
    const view = render(
      createElement(FlowCanvas, { graph, layout, selected: 'self', onSelect: () => {} })
    );
    const d = view.host.querySelector('svg > path')?.getAttribute('d') ?? '';
    const ys = [...d.matchAll(/,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(ys.some((y) => y < layout.nodes[0].y)).toBe(true);
    view.unmount();

    const memoSymbol = Symbol.for('react.memo');
    for (const component of [
      FlowWorkspace,
      FlowCanvas,
      FlowTreeReader,
      FlowDependencyConsole,
      FlowParentResults,
      FlowJson,
    ]) {
      expect((component as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    }
  });
});
