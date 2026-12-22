import { describe, expect, test } from 'bun:test';
import { NAV } from '../src/components/layout/navigation';
import { titleFor } from '../src/components/layout/pageTitle';
import { WORKFLOW_SECTIONS, workflowSectionFor } from '../src/pages/control/Workflows';

describe('dedicated Workflow navigation', () => {
  test('exposes every section as an exact sidebar destination', () => {
    const entry = NAV.find((item) => item.label === 'Workflows');
    const items = [entry!, ...(entry?.pages ?? [])];
    expect(items.map(({ to, label, end }) => ({ to, label, end }))).toEqual([
      { to: '/workflows', label: 'Workflows', end: true },
      { to: '/workflows/executions', label: 'Executions', end: true },
      { to: '/workflows/waiting', label: 'Waiting & Signals', end: true },
      { to: '/workflows/compensation', label: 'Compensation', end: true },
      { to: '/workflows/archive', label: 'Archive', end: true },
      { to: '/flows', label: 'Job Flows', end: true },
    ]);
  });

  test('pins each operational section to the correct persisted scope', () => {
    expect(workflowSectionFor('/workflows')).toMatchObject({ kind: 'active', state: '' });
    expect(workflowSectionFor('/workflows/executions')).toMatchObject({
      kind: 'active',
      state: '',
    });
    expect(workflowSectionFor('/workflows/executions').lockKind).toBeUndefined();
    expect(workflowSectionFor('/workflows/waiting')).toMatchObject({
      kind: 'active',
      state: 'waiting',
      lockKind: true,
      lockState: true,
    });
    expect(workflowSectionFor('/workflows/compensation')).toMatchObject({
      kind: 'active',
      state: 'compensation',
      lockKind: true,
      lockState: true,
    });
    expect(workflowSectionFor('/workflows/archive')).toMatchObject({
      kind: 'archive',
      state: '',
      lockKind: true,
    });
    expect(Object.keys(WORKFLOW_SECTIONS)).toHaveLength(5);
  });

  test('gives every section an unambiguous document title', () => {
    expect(titleFor('/workflows')).toBe('Workflow · Overview');
    expect(titleFor('/workflows/executions')).toBe('Workflow · Executions');
    expect(titleFor('/workflows/waiting')).toBe('Workflow · Waiting & Signals');
    expect(titleFor('/workflows/compensation')).toBe('Workflow · Compensation');
    expect(titleFor('/workflows/archive')).toBe('Workflow · Archive');
  });
});
