import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { WorkflowControlRepository } from '../src/features/workflows/application/WorkflowControlRepository';
import {
  loadWorkflowOverviewSnapshot,
  type WorkflowRepository,
} from '../src/features/workflows/application/WorkflowRepository';
import { buildExecutionHistory } from '../src/features/workflows/domain/executionHistory';
import { workflowSectionFor } from '../src/features/workflows/domain/workflowSections';
import { bqWorkflowControlRepository } from '../src/features/workflows/infrastructure/bqWorkflowControlRepository';
import { ExecutionDetail } from '../src/features/workflows/ui/ExecutionDetail';
import { StepTimeline } from '../src/features/workflows/ui/StepTimeline';
import { useWorkflowCommand } from '../src/features/workflows/ui/useWorkflowCommand';
import { systemWorkflowClock } from '../src/features/workflows/ui/WorkflowDetailState';
import { WorkflowPage } from '../src/features/workflows/ui/WorkflowPage';
import { WorkflowRuntimePanel } from '../src/features/workflows/ui/WorkflowRuntimePanel';
import { JsonBlock } from '../src/features/workflows/ui/WorkflowValue';
import {
  button,
  change,
  click,
  deferred,
  installStableFixHooks,
  render,
  settle,
  waitFor,
} from './control-pages-stable-fixes.helpers';
import { renderHook } from './domSetup';

installStableFixHooks();
const realConfirm = window.confirm;
const realSetInterval = window.setInterval;
const realClearInterval = window.clearInterval;

beforeEach(() => {
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
  window.confirm = () => true;
});

afterEach(() => {
  window.confirm = realConfirm;
  window.setInterval = realSetInterval;
  window.clearInterval = realClearInterval;
});

const ctrl = (overrides: Partial<WorkflowControlRepository> = {}): WorkflowControlRepository => ({
  status: async () => ({ configured: true, ready: true, workflowNames: ['wf-a'] }),
  initialize: async () => ({ configured: true, ready: true, workflowNames: ['wf-a'] }),
  reload: async () => ({ configured: true, ready: true, workflowNames: ['wf-a'] }),
  start: async (workflowName) => ({ id: 'run-1', workflowName }),
  signal: async () => undefined,
  recover: async () => ({ running: 0, waiting: 0, compensating: 0, total: 0 }),
  resumeCompensation: async () => undefined,
  abandonCompensation: async () => undefined,
  archive: async () => 0,
  cleanup: async () => 0,
  ...overrides,
});

const statsOf = (running: number, waiting = 0) => ({
  ok: true,
  available: true,
  activeTotal: running + waiting,
  archiveTotal: 0,
  states: { running, waiting, completed: 0, failed: 0, compensating: 0, 'compensation-stuck': 0 },
  workflowNames: ['wf'],
});

const row = (id: string, state: 'running' | 'waiting' = 'running') => ({
  id,
  workflowName: 'wf',
  state,
  currentNodeIndex: 0,
  createdAt: 1,
  updatedAt: 2,
});

describe('Batch G Section 7 — Workflows bugs & perf', () => {
  test('workflowSectionFor strips trailing slashes, executionHistory emits fallback, JsonBlock renders null distinctly, control repo rejects ./..', async () => {
    expect(workflowSectionFor('/workflows/waiting/').id).toBe('waiting');
    expect(workflowSectionFor('/workflows/archive///').id).toBe('archive');

    const history = buildExecutionHistory({
      ...row('ex-1'),
      input: {},
      steps: { charge: { status: 'completed' }, notify: { status: 'failed', error: 'boom' } },
      signals: {},
      resolvedSteps: [],
      decisions: {},
    });
    expect(history.find((item) => item.id === 'step:charge:completed')?.at).toBeUndefined();
    expect(history.some((item) => item.id === 'step:charge:completed')).toBe(true);
    expect(history.filter((item) => item.id.startsWith('step:notify:'))).toHaveLength(1);

    const nullView = render(createElement(JsonBlock, { value: null }));
    expect(nullView.host.textContent).toBe('null');
    nullView.unmount();
    const undefView = render(createElement(JsonBlock, { value: undefined }));
    expect(undefView.host.textContent).toBe('None');
    undefView.unmount();

    await expect(bqWorkflowControlRepository.signal('..', 'ev', {})).rejects.toThrow();
    await expect(bqWorkflowControlRepository.resumeCompensation('.')).rejects.toThrow();
    await expect(bqWorkflowControlRepository.abandonCompensation('..')).rejects.toThrow();
  });

  test('useWorkflowCommand runs onApplied across draft edits; WorkflowRuntimePanel decouples reload, clears init/validation errors, refetches in parallel', async () => {
    let applied = 0;
    const pending = deferred<string>();
    const hook = renderHook(
      ({ scope }: { scope: string }) =>
        useWorkflowCommand({
          operationGroup: 'wf-draft-applied',
          scopeKey: scope,
          onApplied: () => {
            applied += 1;
          },
        }),
      { scope: 'draft-1' }
    );
    act(() => void hook.result.current.run('start', () => pending.promise));
    hook.rerender({ scope: 'draft-2' });
    await act(async () => {
      pending.resolve('ok');
      await Promise.resolve();
    });
    await settle(5);
    expect(applied).toBe(1);
    hook.unmount();

    let rejectReload!: (error: Error) => void;
    let reloadAttempt = 0;
    let statusPhase = 0;
    const statusGate = deferred<{ configured: boolean; ready: boolean; workflowNames: string[] }>();
    let onAppliedStarted = false;
    const repo = ctrl({
      status: async () => {
        statusPhase += 1;
        if (statusPhase === 1)
          return { configured: true, ready: false, needsInitialization: true, workflowNames: [] };
        if (statusPhase === 2) return statusGate.promise;
        return { configured: true, ready: false, needsInitialization: false, workflowNames: [] };
      },
      initialize: async () => Promise.reject(new Error('init exploded')),
      reload: async () => {
        reloadAttempt += 1;
        if (reloadAttempt === 1) {
          return new Promise<never>((_res, rej) => {
            rejectReload = rej;
          });
        }
        return { configured: true, ready: true, workflowNames: ['wf-a'] };
      },
    });

    const view = render(
      createElement(WorkflowRuntimePanel, {
        repository: repo,
        onApplied: () => {
          onAppliedStarted = true;
        },
      })
    );
    await waitFor(
      () =>
        view.host.textContent?.includes('init exploded') === true &&
        !button(view.host, 'Reload definitions').disabled
    );

    // Typing during reload must NOT swallow reload error
    click(button(view.host, 'Reload definitions'));
    await settle(5);
    change(view.host.querySelector('input[aria-label="Registered workflow"]') as Element, 'typed');
    rejectReload(new Error('reload boom'));
    await waitFor(() => view.host.textContent?.includes('reload boom') === true);

    // Parallel refetch + ready clears stale initialization error permanently
    click(button(view.host, 'Reload definitions'));
    await waitFor(() => onAppliedStarted);
    statusGate.resolve({ configured: true, ready: true, workflowNames: ['wf-a'] });
    await waitFor(() => view.host.textContent?.includes('Handlers loaded') === true);
    expect(view.host.textContent).not.toContain('init exploded');
    view.unmount();
  });

  test('WorkflowPage merges offset clamp and selection effects; overview skips zero states; clock multiplexes; StepTimeline lazy; memoized', async () => {
    const Loc = () => createElement('output', { 'data-testid': 'wf-loc' }, useLocation().search);
    let shrunk = false;
    let offset25AfterShrink = 0;
    const pageRepo: WorkflowRepository = {
      stats: async () => statsOf(shrunk ? 1 : 26),
      list: async (q) => {
        if (shrunk && q.offset === 25) offset25AfterShrink += 1;
        return {
          ok: true,
          available: true,
          executions: q.offset === 0 ? [row('run-1')] : shrunk ? [] : [row('run-26')],
          total: shrunk ? 1 : 26,
          limit: 25,
          offset: q.offset,
        };
      },
      get: async (id) => ({
        ok: true,
        execution: {
          ...row(id),
          input: {},
          steps: {},
          signals: {},
          resolvedSteps: [],
          decisions: {},
        },
      }),
    };
    const view = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/workflows/executions?offset=25'] },
        createElement(WorkflowPage, { repository: pageRepo, controlRepository: ctrl() }),
        createElement(Loc)
      )
    );
    await waitFor(() => view.host.textContent?.includes('run-26') === true);
    shrunk = true;
    click(button(view.host, 'Refresh'));
    await waitFor(() => view.host.textContent?.includes('run-1') === true);
    expect(offset25AfterShrink).toBe(1);
    expect(view.host.querySelector('[data-testid="wf-loc"]')?.textContent).not.toContain(
      'offset=25'
    );
    view.unmount();

    const queriedStates: Array<string | undefined> = [];
    const snap = await loadWorkflowOverviewSnapshot(
      {
        stats: async () => statsOf(2, 1),
        list: async (q) => {
          queriedStates.push(q.state);
          return {
            ok: true,
            available: true,
            executions: [row('w-1', 'waiting')],
            total: 1,
            limit: 25,
            offset: 0,
          };
        },
        get: async () => Promise.reject(new Error('unused')),
      },
      25
    );
    expect(queriedStates).toEqual(['waiting']);
    expect(snap.page.total).toBe(1);

    let intervals = 0;
    window.setInterval = ((_fn: TimerHandler) =>
      ++intervals) as unknown as typeof window.setInterval;
    window.clearInterval = (() => {}) as unknown as typeof window.clearInterval;
    const u1 = systemWorkflowClock.subscribe(() => {});
    const u2 = systemWorkflowClock.subscribe(() => {});
    expect(intervals).toBe(1);
    u1();
    u2();

    const tl = render(
      createElement(StepTimeline, {
        steps: { s1: { status: 'completed', result: { secretMarker: 98765 } } },
        onSelect: () => {},
      })
    );
    expect(tl.host.textContent).not.toContain('98765');
    const details = tl.host.querySelector('details') as HTMLDetailsElement;
    act(() => {
      details.open = true;
      details.dispatchEvent(new window.Event('toggle'));
    });
    expect(tl.host.textContent).toContain('98765');
    tl.unmount();

    const memoSymbol = Symbol.for('react.memo');
    for (const component of [JsonBlock, ExecutionDetail, WorkflowRuntimePanel]) {
      expect((component as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    }
  });
});
