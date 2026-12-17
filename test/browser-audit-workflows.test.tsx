import { describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { buildExecutionHistory } from '../src/features/workflows/domain/executionHistory';
import {
  awaitedSignal,
  stepLabel,
  userStepProgress,
} from '../src/features/workflows/domain/stepNames';
import {
  countLabel,
  openExecutionCount,
  workflowEmptyCopy,
  workflowSectionFor,
} from '../src/features/workflows/domain/workflowSections';
import { ExecutionSummary } from '../src/features/workflows/ui/ExecutionSummary';
import { ageClause, listPhrase } from '../src/features/workflows/ui/WorkflowMaintenancePanel';
import { WorkflowSectionControls } from '../src/features/workflows/ui/WorkflowSectionControls';
import type { WorkflowExecutionDetail } from '../src/lib/bqTypes';
import { EnvVarsEditor } from '../src/pages/control/server/EnvVarsEditor';
import { ensureDom } from './domSetup';

ensureDom();

function execution(overrides: Partial<WorkflowExecutionDetail> = {}): WorkflowExecutionDetail {
  return {
    id: 'wf-1',
    workflowName: 'order-approval',
    state: 'waiting',
    currentNodeIndex: 1,
    createdAt: 1_000,
    updatedAt: 2_000,
    input: {},
    steps: {},
    signals: {},
    ...overrides,
  };
}

function renderText(detail: WorkflowExecutionDetail): string {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() =>
    root.render(createElement(ExecutionSummary, { execution: detail, onSelect: () => {} }))
  );
  const text = host.textContent ?? '';
  act(() => root.unmount());
  host.remove();
  return text;
}

describe('workflow copy', () => {
  test('counts read in the singular for one item', () => {
    expect(countLabel(1, 'execution')).toBe('1 execution');
    expect(countLabel(0, 'execution')).toBe('0 executions');
    expect(countLabel(2, 'record')).toBe('2 records');
  });

  test('open executions exclude terminal rows the active store still keeps', () => {
    const states = {
      running: 1,
      waiting: 2,
      completed: 40,
      failed: 3,
      compensating: 1,
      'compensation-stuck': 1,
      cancelled: 5,
    };
    expect(openExecutionCount(states)).toBe(5);
  });

  test('empty sections name only the filters they offer', () => {
    expect(workflowEmptyCopy('waiting', { workflowName: '', state: 'waiting' }).hint).not.toContain(
      'store'
    );
    expect(workflowEmptyCopy('compensation', { workflowName: 'refund', state: '' }).hint).toBe(
      'Clear the workflow filter to include every workflow.'
    );
    expect(workflowEmptyCopy('archive', { workflowName: '', state: 'failed' }).hint).toBe(
      'Change the workflow or outcome filter.'
    );
    expect(workflowEmptyCopy('executions', { workflowName: '', state: '' }).hint).toContain(
      'store'
    );
  });

  test('the compensation subtitle promises only the states its list shows', () => {
    const section = workflowSectionFor('/workflows/compensation');
    expect(section.state).toBe('compensation');
    expect(section.description).not.toMatch(/completed|skipped/);
    expect(section.description).toContain('running or stuck');
  });

  test('the archive outcome filter offers every terminal outcome', async () => {
    ensureDom();
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(WorkflowSectionControls, {
          section: workflowSectionFor('/workflows/archive'),
          kind: 'archive',
          workflowName: '',
          state: '',
          total: 4,
          onKind: () => {},
          onWorkflowName: () => {},
          onState: () => {},
        })
      );
    });
    const outcomes = Array.from(host.querySelectorAll('option')).map((option) => option.value);
    expect(outcomes).toEqual(expect.arrayContaining(['completed', 'failed', 'cancelled']));
    await act(async () => root.unmount());
  });

  test('maintenance confirmations list states and ages naturally', () => {
    expect(listPhrase(['completed'])).toBe('completed');
    expect(listPhrase(['completed', 'failed'])).toBe('completed and failed');
    expect(listPhrase(['completed', 'failed', 'cancelled'])).toBe(
      'completed, failed and cancelled'
    );
    expect(ageClause(0)).toBe('of any age');
    expect(ageClause(1)).toBe('at least 1 hour old');
    expect(ageClause(24)).toBe('at least 24 hours old');
  });
});

describe('workflow step bookkeeping', () => {
  const steps = {
    prepare: { status: 'completed' as const, startedAt: 1_000, completedAt: 1_000 },
    '__waitFor:approved': { status: 'running' as const, startedAt: 1_000 },
  };

  test('engine wait records read by meaning and are not counted as steps', () => {
    expect(stepLabel('__waitFor:approved')).toEqual({
      label: 'Wait for signal "approved"',
      internal: true,
    });
    expect(stepLabel('prepare')).toEqual({ label: 'prepare', internal: false });
    expect(userStepProgress(steps)).toEqual({ completed: 1, total: 1 });
  });

  test('the awaited signal comes from the running timed-wait record', () => {
    expect(awaitedSignal(execution({ steps }))).toBe('approved');
    expect(awaitedSignal(execution({ steps, waitEvent: 'meta-event' }))).toBe('meta-event');
    expect(awaitedSignal(execution({ steps, state: 'running' }))).toBeUndefined();
    expect(awaitedSignal(execution({ steps: { prepare: steps.prepare } }))).toBeUndefined();
  });

  test('history keeps a step start before its outcome when both share a timestamp', () => {
    const history = buildExecutionHistory(
      execution({
        state: 'completed',
        createdAt: 1_000,
        updatedAt: 1_000,
        steps: {
          prepare: { status: 'completed', startedAt: 1_000, completedAt: 1_000 },
          finish: { status: 'completed', startedAt: 1_000, completedAt: 1_000 },
        },
      })
    ).map((item) => item.id);
    expect(history).toEqual([
      'execution-started',
      'step:prepare:started',
      'step:prepare:settled',
      'step:finish:started',
      'step:finish:settled',
      'execution-settled',
    ]);
  });

  test('history titles a wait record by meaning', () => {
    const titles = buildExecutionHistory(execution({ steps })).map((item) => item.title);
    expect(titles).toContain('Wait for signal "approved" started');
    expect(titles.join('|')).not.toContain('__waitFor');
  });
});

describe('execution summary', () => {
  test('a waiting run shows its signal and counts only user steps', () => {
    const text = renderText(
      execution({
        steps: {
          prepare: { status: 'completed', startedAt: 1_000, completedAt: 1_000 },
          '__waitFor:approved': { status: 'running', startedAt: 1_000 },
        },
      })
    );
    expect(text).toContain('Waiting for signalapproved');
    expect(text).toContain('1/1 completed');
    expect(text).toContain('Wait for signal "approved"');
    expect(text).not.toContain('__waitFor');
  });

  test('a cancelled run shows its reason as a cancel reason, not a failure', () => {
    const text = renderText(
      execution({ state: 'cancelled', cancelled: true, failureReason: 'operator request' })
    );
    expect(text).toContain('Cancel reasonoperator request');
    expect(text).not.toContain('Failure');
  });

  test('a failed run keeps the failure alert', () => {
    const text = renderText(execution({ state: 'failed', failureReason: 'card declined' }));
    expect(text).toContain('Failurecard declined');
  });
});

describe('workflow runtime environment', () => {
  test('the env editor offers every variable the workflow runtime reads', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(EnvVarsEditor, { value: {}, onChange: () => undefined })));
    const text = host.textContent ?? '';
    for (const name of [
      'BUNQUEUE_WORKFLOW_MODULE',
      'BUNQUEUE_WORKFLOW_QUEUE_NAME',
      'BUNQUEUE_WORKFLOW_CONCURRENCY',
      'BUNQUEUE_WORKFLOW_POSTGRES_URL',
      'BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE',
    ]) {
      expect(text).toContain(`+ ${name}`);
    }
    act(() => root.unmount());
    host.remove();
  });
});
