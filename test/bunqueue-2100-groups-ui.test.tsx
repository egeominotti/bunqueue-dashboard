import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type {
  QueueGroupStatus,
  QueueOperationsRepository,
} from '../src/features/queue-operations/application/QueueOperationsRepository';
import { QueueOperationsPanel } from '../src/features/queue-operations/ui/QueueOperationsPanel';
import { ensureDom, settle } from './domSetup';
import { repositoryOf } from './queue-operations-ui.repository';

const mounted = new Set<() => void>();
let originalConnection: ReturnType<typeof useConnectionStore.getState>;

beforeEach(() => {
  ensureDom();
  originalConnection = useConnectionStore.getState();
  useConnectionStore.setState({
    baseUrl: 'http://queue-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: '',
    agentToken: '',
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  useConnectionStore.setState(originalConnection, true);
});

function repository(calls: string[]): QueueOperationsRepository {
  const base = repositoryOf(calls);
  return {
    ...base,
    groups: async (queue, status, start, end) => {
      calls.push(`groups:${queue}:${status}:${start}:${end}`);
      const all: { id: string; status: QueueGroupStatus }[] = [
        { id: 'tenant-a', status: 'waiting' },
        { id: 'tenant-b', status: 'maxed' },
        { id: 'tenant-c', status: 'paused' },
      ];
      return {
        total: all.length,
        counts: { waiting: 1, limited: 0, maxed: 1, paused: 1 },
        groups: status
          ? all.filter((entry) => entry.status === status).map((entry) => ({ ...entry, count: 3 }))
          : all,
      };
    },
    setGroupConcurrency: async (queue, groupId, concurrency, ttlSeconds) => {
      calls.push(`set-concurrency:${queue}:${groupId}:${concurrency}:${ttlSeconds}`);
    },
  };
}

describe('Bunqueue 2.10 group browser UI', () => {
  test('lists, filters and inspects groups with status and stored meta', async () => {
    const calls: string[] = [];
    const { host } = render(calls);
    await settle(10);

    click(host, 'List groups');
    await settle(5);
    expect(calls).toContain('groups:orders:undefined:0:24');
    expect(host.textContent).toContain('tenant-b');
    expect(host.textContent).toContain('maxed');
    expect(host.textContent).toContain('All3');

    click(host, 'paused1');
    await settle(5);
    expect(calls).toContain('groups:orders:paused:0:24');
    expect(host.textContent).toContain('Pending jobs');
    expect(host.textContent).not.toContain('tenant-a');

    act(() => labelled(host, 'Inspect group tenant-c').click());
    await settle(5);
    expect(calls.some((call) => call.startsWith('group:orders:tenant-c:'))).toBe(true);
    expect(groupIdInput(host).value).toBe('tenant-c');
    expect(host.textContent).toContain('Stored meta');
    expect(host.textContent).toContain('concurrency 2');
  });

  test('a group mutation re-reads the listed page so its status is never stale', async () => {
    const calls: string[] = [];
    const { host } = render(calls);
    await settle(10);

    click(host, 'List groups');
    await settle(5);
    click(host, 'paused1');
    await settle(5);
    act(() => labelled(host, 'Inspect group tenant-c').click());
    await settle(5);
    const listed = () => calls.filter((call) => call === 'groups:orders:paused:0:24').length;
    expect(listed()).toBe(1);

    click(host, 'Pause group');
    await settle(10);
    expect(calls).toContain('group-pause:orders:tenant-c');
    expect(listed()).toBe(2);
  });

  test('applies a permanent or expiring group concurrency override', async () => {
    const calls: string[] = [];
    const { host } = render(calls);
    await settle(10);

    click(host, 'Set concurrency');
    await settle(5);
    const ttl = numberInput(host, 'Concurrency TTL (s)');
    setValue(ttl, '90');
    click(host, 'Set concurrency');
    await settle(5);
    expect(calls.filter((call) => call.startsWith('set-concurrency'))).toEqual([
      'set-concurrency:orders:default:1:undefined',
      'set-concurrency:orders:default:1:90',
    ]);

    setValue(ttl, '-5');
    await settle(1);
    expect(button(host, 'Set concurrency').disabled).toBe(true);
    expect(host.textContent).toContain('Concurrency TTL must be blank (permanent)');
  });
});

function render(calls: string[]) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(QueueOperationsPanel, { queue: 'orders', repository: repository(calls) })
      )
    )
  );
  const unmount = () => {
    if (!mounted.delete(unmount)) return;
    act(() => root.unmount());
    host.remove();
  };
  mounted.add(unmount);
  return { host };
}

function button(host: HTMLElement, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find(
    (entry) => entry.textContent?.replace(/\s+/g, '') === text.replace(/\s+/g, '')
  );
  if (!found) throw new Error(`Missing button ${text}`);
  return found;
}

function click(host: HTMLElement, text: string): void {
  act(() => button(host, text).click());
}

function labelled(host: HTMLElement, label: string): HTMLButtonElement {
  const found = host.querySelector(`button[aria-label="${label}"]`);
  if (!(found instanceof window.HTMLButtonElement)) throw new Error(`Missing ${label}`);
  return found;
}

function numberInput(host: HTMLElement, label: string): HTMLInputElement {
  const field = [...host.querySelectorAll('label')].find((entry) =>
    entry.textContent?.startsWith(label)
  );
  const id = field?.getAttribute('for');
  const found = id ? host.querySelector(`[id="${id}"]`) : field?.querySelector('input');
  if (!(found instanceof window.HTMLInputElement)) throw new Error(`Missing input ${label}`);
  return found;
}

function groupIdInput(host: HTMLElement): HTMLInputElement {
  return numberInput(host, 'Group ID');
}

function setValue(element: HTMLInputElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      element,
      value
    );
    const propsKey = Object.getOwnPropertyNames(element).find((key) =>
      key.startsWith('__reactProps$')
    );
    const props = propsKey
      ? ((element as unknown as Record<string, unknown>)[propsKey] as {
          onChange?: (event: { target: HTMLInputElement; currentTarget: HTMLInputElement }) => void;
        })
      : undefined;
    props?.onChange?.({ target: element, currentTarget: element });
  });
}
