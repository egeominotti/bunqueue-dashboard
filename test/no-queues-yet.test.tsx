import { afterEach, describe, expect, test } from 'bun:test';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { OverviewQueueTable } from '../src/pages/control/overview/OverviewQueueTable';
import { QueuesTable } from '../src/pages/control/queues/QueuesTable';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
});

function mount(el: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(<MemoryRouter>{el}</MemoryRouter>));
  return host;
}

function firstJobLink(host: HTMLElement) {
  return [...host.querySelectorAll('a')].find((a) => a.getAttribute('href') === '/add-job');
}

const queuesTable = (search: string) => (
  <QueuesTable
    rows={[]}
    hasData
    error={null}
    search={search}
    sortCol={null}
    sortDir="desc"
    bulkBusy={false}
    busy={new Set()}
    onSort={() => {}}
    onToggle={() => {}}
  />
);

describe('empty broker', () => {
  test('Overview explains where queues come from and links to Add Job', () => {
    const host = mount(<OverviewQueueTable details={[]} />);
    expect(host.textContent).toContain('A queue appears when its first job is added.');
    expect(firstJobLink(host)?.textContent).toBe('Add a job');
  });

  test('Queues does the same, but a search with no match stays a search result', () => {
    const empty = mount(queuesTable(''));
    expect(firstJobLink(empty)?.textContent).toBe('Add a job');
    const searched = mount(queuesTable('billing'));
    expect(searched.textContent).toContain('No queues match your search.');
    expect(firstJobLink(searched)).toBeUndefined();
  });
});
