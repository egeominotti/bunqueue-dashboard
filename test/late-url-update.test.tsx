import { afterEach, expect, test } from 'bun:test';
import { act, lazy, Suspense, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import {
  WORKFLOW_SECTIONS,
  type WorkflowSection,
} from '../src/features/workflows/domain/workflowSections';
import { useWorkflowUrlState } from '../src/features/workflows/ui/useWorkflowUrlState';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
});

const overview = Object.values(WORKFLOW_SECTIONS).find(
  (section: WorkflowSection) => section.id === 'overview'
) as WorkflowSection;
let state: ReturnType<typeof useWorkflowUrlState>;

function Overview() {
  const current = useWorkflowUrlState(overview);
  useLayoutEffect(() => {
    state = current;
  });
  return <Link to="/next">next</Link>;
}

test('a page that is being left does not pull the visitor back', () => {
  const browser = window as unknown as { happyDOM: { setURL: (url: string) => void } };
  const before = window.location.href;
  browser.happyDOM.setURL('http://localhost/base/workflows');
  // The next page is still downloading, so Overview stays mounted meanwhile.
  const Next = lazy(() => new Promise<never>(() => {}));
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
    browser.happyDOM.setURL(before);
  });
  act(() =>
    root.render(
      <BrowserRouter basename="/base">
        <Suspense>
          <Routes>
            <Route path="/workflows" element={<Overview />} />
            <Route path="/next" element={<Next />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    )
  );
  act(() => state.select({ id: 'wf_1', source: 'page' }, true));
  expect(window.location.search).toContain('execution=wf_1');

  act(() => host.querySelector('a')!.click());
  expect(window.location.pathname).toBe('/base/next');
  expect(host.textContent).toContain('next');
  // A refresh of the old page arrives now and selects another execution.
  act(() => state.select({ id: 'wf_2', source: 'page' }, true));
  expect(window.location.pathname).toBe('/base/next');
});
