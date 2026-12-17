import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Graph } from '../src/features/flows/domain/flowSnapshot';
import { FlowInspector } from '../src/features/flows/ui/FlowInspector';

function graphOf(ids: string[], edges: Graph['edges']): Graph {
  return {
    jobs: new Map(ids.map((id) => [id, { id, queue: 'reports', state: 'waiting' } as never])),
    edges,
    truncated: false,
    failed: 0,
    failures: new Map(),
    issues: [],
    policyNotes: [],
    cycle: null,
    limitations: [],
  } as Graph;
}

const summary = (graph: Graph) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, {}, createElement(FlowInspector, { graph, selected: 'p' }))
  );

describe('flow inspector counts', () => {
  test('node and edge counts read in the singular for one', () => {
    const edge = { from: 'p', to: 'c', kind: 'child' } as never;
    expect(summary(graphOf(['p', 'c'], [edge]))).toContain('2 nodes · 1 edge<');
    expect(summary(graphOf(['p'], []))).toContain('1 node · 0 edges');
  });
});
