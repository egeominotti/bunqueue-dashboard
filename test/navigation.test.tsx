import { afterEach, describe, expect, test } from 'bun:test';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router';
import { locateInNav, NAV } from '../src/components/layout/navigation';
import { Sidebar } from '../src/components/layout/Sidebar';
import { ensureDom } from './domSetup';

ensureDom();
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function openSidebar(path: string) {
  let navigate: (to: string) => void = () => {};
  function Probe() {
    const go = useNavigate();
    useEffect(() => {
      navigate = (to) => void go(to);
    }, [go]);
    return null;
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Sidebar open />
        <Probe />
      </MemoryRouter>
    )
  );
  cleanups.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  const nav = host.querySelector('nav')!;
  return {
    go: (to: string) => act(() => navigate(to)),
    links: () => [...nav.querySelectorAll('a')].map((link) => link.getAttribute('href')),
    current: () =>
      [...nav.querySelectorAll('[aria-current="page"]')].map((link) => link.getAttribute('href')),
    toggle: (label: string) =>
      nav.querySelector<HTMLButtonElement>(`button[aria-label="${label} pages"]`)!,
  };
}

const MAIN = NAV.map((entry) => entry.to);
// Every destination the menu offered when it was one flat list of 36.
const DESTINATIONS =
  '/ /fleet /queues /jobs /search /failures /dlq /cron /workflows /flows /workflows/executions /workflows/waiting /workflows/compensation /workflows/archive /metrics /metrics/history /monitoring /workers /relay /logs /alerts /server /add-job /jobs/bulk-add /job /queue-control /dlq-control /webhooks /diagnostics /benchmark /database /mcp /usage /s3 /audit /settings';

describe('main menu', () => {
  test('is short, and still reaches every page once', () => {
    expect(NAV.length).toBeLessThanOrEqual(12);
    const all = NAV.flatMap((entry) => [entry.to, ...(entry.pages ?? []).map((page) => page.to)]);
    expect(all.sort()).toEqual(DESTINATIONS.split(' ').sort());
  });

  test('shows only the main entries until a section is open', () => {
    const menu = openSidebar('/');
    expect(menu.links()).toEqual(MAIN);
    expect(menu.current()).toEqual(['/']);
    expect(menu.toggle('Jobs').getAttribute('aria-expanded')).toBe('false');

    menu.go('/dlq');
    expect(menu.links()).toContain('/dlq-control');
    expect(menu.links()).not.toContain('/search');
    expect(menu.current()).toEqual(['/dlq']);
    expect(menu.toggle('Failures').getAttribute('aria-expanded')).toBe('true');
  });

  test('a section opens and closes without leaving the page', () => {
    const menu = openSidebar('/');
    act(() => menu.toggle('Server').click());
    expect(menu.links()).toContain('/database');
    expect(menu.current()).toEqual(['/']);
    act(() => menu.toggle('Server').click());
    expect(menu.links()).toEqual(MAIN);

    // The section of the current page can be closed too, and stays closed.
    menu.go('/jobs');
    act(() => menu.toggle('Jobs').click());
    expect(menu.links()).toEqual(MAIN);
  });

  test('knows which section any address belongs to', () => {
    const at = (path: string) => {
      const found = locateInNav(path);
      return found && [found.entry.label, found.page?.label];
    };
    expect(at('/jobs')).toEqual(['Jobs', undefined]);
    expect(at('/jobs/bulk-add')).toEqual(['Jobs', 'Bulk Add']);
    expect(at('/queues/emails')).toEqual(['Queues', undefined]);
    expect(at('/Metrics/History/')).toEqual(['Metrics', 'Metric history']);
    expect(at('/')).toEqual(['Overview', undefined]);
    expect(at('/nowhere')).toBeNull();
    expect(at('/jobs-classic')).toBeNull();
  });
});
