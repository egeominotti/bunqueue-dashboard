import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { probeFleet } from '../src/features/fleet/fleetClient';
import type { FlowOperationsRepository } from '../src/features/flows/application/FlowOperationsRepository';
import { FlowParentResults } from '../src/features/flows/ui/FlowParentResults';
import type { WorkflowControlRepository } from '../src/features/workflows/application/WorkflowControlRepository';
import {
  loadWorkflowOverviewSnapshot,
  type WorkflowRepository,
} from '../src/features/workflows/application/WorkflowRepository';
import { workflowSectionFor } from '../src/features/workflows/domain/workflowSections';
import { WorkflowFilters } from '../src/features/workflows/ui/WorkflowFilters';
import { WorkflowPage } from '../src/features/workflows/ui/WorkflowPage';
import { JsonBlock } from '../src/features/workflows/ui/WorkflowValue';
import { ensureDom, settle } from './domSetup';

const realFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    profiles: [
      { id: 'a', name: 'Node A', baseUrl: 'http://a.test', agentBaseUrl: 'http://a.agent' },
    ],
    activeProfileId: 'a',
    baseUrl: 'http://a.test',
    agentBaseUrl: 'http://a.agent',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    profiles: [
      { id: 'default', name: 'Local', baseUrl: '/api', agentBaseUrl: 'http://localhost:6800' },
    ],
    activeProfileId: 'default',
    baseUrl: '/api',
    agentBaseUrl: 'http://localhost:6800',
    token: '',
    agentToken: '',
  });
});

function mount(element: ReturnType<typeof createElement>): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(element));
  return host;
}

describe('Batch 3 audit regressions — workflows, flows & fleet', () => {
  test('Workflows: overview renders pulse + No intervention required when 0 need attention; snapshot deduplicates; JsonBlock & filters', async () => {
    const emptyStats = {
      ok: true,
      available: true,
      activeTotal: 4,
      archiveTotal: 9,
      states: {
        running: 1,
        waiting: 0,
        completed: 3,
        failed: 0,
        compensating: 0,
        'compensation-stuck': 0,
      },
      workflowNames: ['checkout'],
    };
    const repo: WorkflowRepository = {
      stats: async () => emptyStats,
      list: async () => ({
        ok: true,
        available: true,
        executions: [],
        total: 0,
        limit: 25,
        offset: 0,
      }),
      get: async () => Promise.reject(new Error('unused')),
    };
    const ctrl: WorkflowControlRepository = {
      status: async () => ({ configured: false, ready: false, workflowNames: [] }),
      initialize: async () => ({ configured: false, ready: false, workflowNames: [] }),
      reload: async () => ({ configured: false, ready: false, workflowNames: [] }),
      start: async () => ({ id: '1', workflowName: 'x' }),
      signal: async () => {},
      recover: async () => ({ running: 0, waiting: 0, compensating: 0, total: 0 }),
      resumeCompensation: async () => {},
      abandonCompensation: async () => {},
      archive: async () => 0,
      cleanup: async () => 0,
    };
    const host = mount(
      createElement(
        MemoryRouter,
        { initialEntries: ['/workflows'] },
        createElement(WorkflowPage, { repository: repo, controlRepository: ctrl })
      )
    );
    await settle(15);
    expect(host.textContent).toContain('No intervention required.');
    expect(host.textContent).toContain('Open executions');
    expect(host.textContent).not.toContain('No executions match these filters');

    const dupRow = {
      id: 'wf-dup',
      workflowName: 'checkout',
      state: 'failed' as const,
      currentNodeIndex: 0,
      createdAt: 100,
      updatedAt: 200,
      stepCount: 1,
      signalCount: 0,
      compensationCount: 0,
    };
    const snap = await loadWorkflowOverviewSnapshot(
      {
        ...repo,
        stats: async () => ({
          ...emptyStats,
          states: { ...emptyStats.states, waiting: 1, failed: 1 },
        }),
        list: async () => ({
          ok: true,
          available: true,
          executions: [dupRow],
          total: 1,
          limit: 25,
          offset: 0,
        }),
      },
      25
    );
    expect(snap.page.executions.map((e) => e.id)).toEqual(['wf-dup']);
    expect(renderToStaticMarkup(createElement(JsonBlock, { value: {} }))).toContain('{}');
    expect(renderToStaticMarkup(createElement(JsonBlock, { value: [] }))).toContain('[]');

    const filterHtml = renderToStaticMarkup(
      createElement(WorkflowFilters, {
        section: workflowSectionFor('/workflows/executions'),
        kind: 'active',
        workflowName: 'archived-only-wf',
        state: '',
        stats: emptyStats,
        onKind: () => {},
        onWorkflowName: () => {},
        onState: () => {},
      })
    );
    expect(filterHtml).toContain('value="archived-only-wf"');
  });

  test('Flows: FlowParentResults splits on newlines only, preserving commas in job IDs', async () => {
    let seenIds: readonly string[] = [];
    const repo = {
      getParentResults: async (ids: readonly string[]) => {
        seenIds = ids;
        return { ok: true, results: {} };
      },
    } as unknown as FlowOperationsRepository;
    const host = mount(
      createElement(FlowParentResults, { repository: repo, initialIds: 'job,1\njob,2' })
    );
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('getParentResults')
    );
    expect(btn?.textContent).toContain('(2)');
    act(() => btn?.click());
    await settle(10);
    expect(seenIds).toEqual(['job,1', 'job,2']);
  });

  test('Fleet: probeFleet rethrows abort instead of fabricating offline and isolates missing profile', async () => {
    const controller = new AbortController();
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener('abort', () =>
          rej(new DOMException('Aborted', 'AbortError'))
        );
      })) as typeof fetch;
    const pending = probeFleet(['a'], controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();

    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/health')) return Promise.resolve(Response.json({ ok: true }));
      return Promise.resolve(
        Response.json({
          status: 'running',
          healthy: true,
          config: { command: 'x', httpPort: 6790, tcpPort: 6789, dataPath: '', extraEnv: {} },
        })
      );
    }) as typeof fetch;
    const snapshots = await probeFleet(['a', 'removed-profile']);
    expect(snapshots.map((s) => s.target.id)).toEqual(['a']);
  });
});
