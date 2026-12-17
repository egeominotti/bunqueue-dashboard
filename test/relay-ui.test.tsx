import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { RelayRepository } from '../src/features/relay/application/RelayRepository';
import { RelayInspector } from '../src/features/relay/ui/RelayInspector';
import { BqError } from '../src/lib/bq';
import { ensureDom, settle } from './domSetup';

const mounted = new Set<() => void>();
let originalConnection: ReturnType<typeof useConnectionStore.getState>;
const PAGE = { start: 0, end: 24, hasMore: false };
const NOW = Date.now();

beforeEach(() => {
  ensureDom();
  originalConnection = useConnectionStore.getState();
  useConnectionStore.setState({
    baseUrl: 'http://queue-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: '',
    agentToken: '',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  useConnectionStore.setState(originalConnection, true);
});

function repositoryOf(calls: string[], overrides: Partial<RelayRepository> = {}): RelayRepository {
  return {
    overview: async (start, end) => {
      calls.push(`overview:${start}:${end}`);
      return {
        namespaces: [
          { namespace: 'audit', counts: { nodes: 0, subscriptions: 0, patterns: 0, retained: 0 } },
          { namespace: 'orders', counts: { nodes: 2, subscriptions: 3, patterns: 2, retained: 1 } },
        ],
        total: 2,
        page: PAGE,
      };
    },
    nodes: async (namespace, start, end) => {
      calls.push(`nodes:${namespace}:${start}:${end}`);
      if (namespace === 'audit') return { items: [], page: PAGE };
      return {
        items: [
          {
            id: 'node-healthy',
            info: { name: 'billing', host: 'api-1', pid: 41, version: '2.0.0' },
            registeredAt: NOW - 60_000,
            leaseUntil: NOW + 20_000,
            lastHeartbeat: NOW - 5_000,
            backlog: 4,
            dropped: 0,
            subscriptions: 2,
          },
          {
            id: 'node-expired',
            info: { name: null, host: null, pid: null, version: null },
            registeredAt: NOW - 600_000,
            leaseUntil: NOW - 90_000,
            lastHeartbeat: null,
            backlog: 10,
            dropped: 7,
            subscriptions: 1,
          },
        ],
        page: { ...PAGE, hasMore: true },
      };
    },
    subscriptions: async (namespace, filter, start, end) => {
      calls.push(`subscriptions:${namespace}:${JSON.stringify(filter ?? null)}:${start}:${end}`);
      return {
        items: [{ nodeId: 'node-healthy', endpointId: 'ep-7', pattern: 'orders.*.created' }],
        page: PAGE,
      };
    },
    patterns: async (namespace) => {
      calls.push(`patterns:${namespace}`);
      return { items: [{ pattern: 'orders.eu.>', subscriptions: 2 }], page: PAGE };
    },
    retained: async (namespace) => {
      calls.push(`retained:${namespace}`);
      return {
        items: [
          {
            topic: 'orders.eu.created',
            mid: '000000000000001-000000',
            ts: NOW - 1_000,
            expiresAt: NOW + 60_000,
            preview: '{"orderId":"ord_1"',
            bytes: 4_096,
            truncated: true,
          },
        ],
        page: PAGE,
        previewChars: 1024,
      };
    },
    connections: async (namespace, nodeId) => {
      calls.push(`connections:${namespace}:${nodeId}`);
      return [{ address: '10.0.0.9:5100', age: 125, idle: 3 }];
    },
    ...overrides,
  };
}

describe('Relay inspector page', () => {
  test('renders namespaces, nodes, subscriptions, patterns, retained data and streams', async () => {
    const calls: string[] = [];
    const { host } = render(createElement(RelayInspector, { repository: repositoryOf(calls) }));
    await settle(10);
    expect(host.querySelector('h1')?.textContent).toBe('Relay');
    expect(host.textContent).toContain('2 active');
    // The first namespace is selected first; pick the one with data.
    expect(host.textContent).toContain('No nodes in this namespace');
    click(host, 'orders');
    await settle(10);
    const nodes = table(host, 'Relay nodes in orders');
    expect(nodes.textContent).toContain('billing');
    expect(nodes.textContent).toContain('host api-1 · pid 41 · v2.0.0');
    expect(nodes.textContent).toContain('Healthy');
    expect(nodes.textContent).toContain('Expired');
    expect(nodes.textContent).toContain('Unnamed node');
    expect(nodes.textContent).toContain('Lease ended');
    const dropped = [...nodes.querySelectorAll('td')].find((cell) => cell.textContent === '7');
    expect(dropped?.className).toContain('text-danger');
    expect(host.textContent).toContain('Next');

    click(host, 'Show');
    await settle(10);
    expect(host.textContent).toContain('10.0.0.9:5100');
    expect(host.textContent).toContain('2m 5s');

    act(() => labelled(host, 'Show subscriptions of billing').click());
    await settle(10);
    expect(table(host, 'Relay subscriptions in orders').textContent).toContain('ep-7');
    expect(calls).toContain('subscriptions:orders:{"nodeId":"node-healthy"}:0:24');
    const form = host.querySelector('form[aria-label="Filter Relay subscriptions"]');
    if (!(form instanceof window.HTMLFormElement)) throw new Error('Missing filter form');
    const select = form.querySelector('select');
    if (!(select instanceof window.HTMLSelectElement)) throw new Error('Missing filter select');
    act(() => {
      select.value = 'pattern';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    change(form.querySelector('input'), 'orders.*.created');
    act(() => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    await settle(10);
    expect(calls).toContain('subscriptions:orders:{"pattern":"orders.*.created"}:0:24');

    click(host, 'patterns');
    await settle(10);
    expect(table(host, 'Relay patterns in orders').textContent).toContain('orders.eu.>');
    act(() => labelled(host, 'Show subscriptions with pattern orders.eu.>').click());
    await settle(10);
    expect(calls).toContain('subscriptions:orders:{"pattern":"orders.eu.>"}:0:24');

    click(host, 'retained');
    await settle(10);
    const retained = table(host, 'Relay retained messages in orders');
    expect(retained.textContent).toContain('orders.eu.created');
    expect(retained.textContent).toContain('4.0 KB');
    expect(retained.textContent).toMatch(/Preview shows the first 1.024 characters\./);
    expect(calls).toContain('nodes:orders:0:24');
    expect(calls).toContain('connections:orders:node-healthy');
  });

  test('says how to recover when the agent or the managed server is unavailable', async () => {
    const unreachable = render(
      createElement(RelayInspector, {
        repository: repositoryOf([], {
          overview: async () => {
            throw new TypeError('Failed to fetch');
          },
        }),
      })
    );
    await settle(10);
    expect(unreachable.host.textContent).toContain('Control agent unavailable');
    expect(unreachable.host.textContent).toContain('bun start');

    const stopped = render(
      createElement(RelayInspector, {
        repository: repositoryOf([], {
          overview: async () => {
            throw new BqError(
              'Start the managed Bunqueue server before using the Relay inspector',
              409
            );
          },
        }),
      })
    );
    await settle(10);
    expect(stopped.host.textContent).toContain('Managed server is not running');
    expect(stopped.host.querySelector('a[href="/server"]')).not.toBeNull();
    // Attach mode reports the same 409: say so instead of only offering Start.
    expect(stopped.host.textContent).toContain('attached to an external Bunqueue');

    const broker = render(
      createElement(RelayInspector, {
        repository: repositoryOf([], {
          overview: async () => {
            throw new BqError('Bunqueue refused RelayGetNamespaces: Unknown command', 502);
          },
        }),
      })
    );
    await settle(10);
    expect(broker.host.textContent).toContain('Unknown command');
  });

  test('shows an empty state when no namespace is active', async () => {
    const { host } = render(
      createElement(RelayInspector, {
        repository: repositoryOf([], {
          overview: async () => ({ namespaces: [], total: 0, page: PAGE }),
        }),
      })
    );
    await settle(10);
    expect(host.textContent).toContain('No active Relay namespaces');
  });
});

function render(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, null, element)));
  const unmount = () => {
    if (!mounted.delete(unmount)) return;
    act(() => root.unmount());
    host.remove();
  };
  mounted.add(unmount);
  return { host, unmount };
}

function table(host: HTMLElement, label: string): HTMLTableElement {
  const found = host.querySelector(`table[aria-label="${label}"]`);
  if (!(found instanceof window.HTMLTableElement)) throw new Error(`Missing table ${label}`);
  return found;
}

function labelled(host: HTMLElement, label: string): HTMLButtonElement {
  const found = host.querySelector(`button[aria-label="${label}"]`);
  if (!(found instanceof window.HTMLButtonElement)) throw new Error(`Missing button ${label}`);
  return found;
}

/** Drive a controlled input through React's own onChange handler. */
function change(element: Element | null, value: string): void {
  if (!element) throw new Error('Missing form control');
  act(() => {
    const field = element as HTMLInputElement;
    const prototype = Object.getPrototypeOf(field) as object;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
    const propsKey = Object.getOwnPropertyNames(field).find((key) =>
      key.startsWith('__reactProps$')
    );
    const props = propsKey
      ? ((field as unknown as Record<string, unknown>)[propsKey] as {
          onChange?: (event: { target: HTMLInputElement }) => void;
        })
      : null;
    if (!props?.onChange) throw new Error('Controlled field has no React onChange handler');
    props.onChange({ target: field });
  });
}

function click(host: HTMLElement, text: string): void {
  const found = [...host.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === text
  );
  if (!found) throw new Error(`Missing button ${text}`);
  act(() => found.click());
}
