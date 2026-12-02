import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { ServerConfig, ServerStatus } from '../src/lib/bqTypes';
import { ConfigCard } from '../src/pages/control/server/ConfigCard';
import {
  createConfigSaveFence,
  parsePortDraft,
  shouldIgnoreStatusBehindSave,
} from '../src/pages/control/server/configEditor';
import { ConfigFormFields } from '../src/pages/control/server/ConfigFormFields';
import { ProcessLogs } from '../src/pages/control/server/ProcessLogs';
import {
  buildLogText,
  formatLogClock,
  prepareLogLine,
} from '../src/pages/control/server/processLogsModel';
import { StatusConsole } from '../src/pages/control/server/StatusConsole';
import { ServerControl } from '../src/pages/control/ServerControl';
import { ensureDom, settle } from './domSetup';
import { changeControl } from './flow-operation-races.helpers';

ensureDom();

const realFetch = globalThis.fetch;
const realConfirm = window.confirm;
const mounted = new Set<() => void>();

function render(element: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let active = true;
  const unmount = () => {
    if (!active) return;
    active = false;
    act(() => root.unmount());
    host.remove();
    mounted.delete(unmount);
  };
  mounted.add(unmount);
  act(() => root.render(element));
  return { host, unmount };
}

function buttonByText(host: ParentNode, text: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`Missing button containing "${text}"`);
  return found;
}

const baseConfig: ServerConfig = {
  command: 'bunqueue start',
  httpPort: 6790,
  tcpPort: 6789,
  dataPath: './data/db.sqlite',
  extraEnv: {},
};

const mkStatus = (overrides: Partial<ServerStatus> = {}): ServerStatus => ({
  status: 'running',
  generation: 1,
  configRevision: 1,
  pid: 123,
  startedAt: Date.now() - 10_000,
  exitCode: null,
  healthy: true,
  config: baseConfig,
  runningConfig: baseConfig,
  db: null,
  ...overrides,
});

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({
    baseUrl: 'http://server-a.test',
    agentBaseUrl: 'http://agent-a.test',
    token: 'tok-a',
    agentToken: 'agent-a',
    refreshMs: 60_000,
  });
});

afterEach(() => {
  for (const unmount of [...mounted]) unmount();
  globalThis.fetch = realFetch;
  window.confirm = realConfirm;
  useConnectionStore.setState({
    baseUrl: '/api',
    agentBaseUrl: '',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — ServerControl fixes and performance', () => {
  test('BUG #5, #6 & #7: revision fence, stale disable, string port draft, pre-confirm validate, onSaved after restart failure', async () => {
    const fence = createConfigSaveFence(baseConfig, 3, baseConfig, 1);
    expect(shouldIgnoreStatusBehindSave(fence, baseConfig, 1)).toBe(true);
    expect(shouldIgnoreStatusBehindSave(fence, baseConfig, 2)).toBe(true);
    expect(shouldIgnoreStatusBehindSave(fence, baseConfig, 3)).toBe(false);
    expect(Number.isNaN(parsePortDraft(''))).toBe(true);
    expect(parsePortDraft('6790')).toBe(6790);
    expect(typeof ConfigFormFields).toBe('function');

    const staleView = render(
      createElement(ConfigCard, {
        status: mkStatus(),
        onSaved: () => {},
        running: true,
        transitioning: false,
        stale: true,
      })
    );
    expect(
      staleView.host.querySelector<HTMLInputElement>('[name="server-command"]')?.disabled
    ).toBe(true);

    let confirmCalls = 0;
    window.confirm = () => {
      confirmCalls += 1;
      return true;
    };
    let onSavedCalls = 0;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === '/control/config') {
        return Promise.resolve(
          Response.json({ ...baseConfig, command: 'bunqueue start --v2', configRevision: 2 })
        );
      }
      return Promise.resolve(Response.json({ ok: false, error: 'restart boom' }, { status: 500 }));
    }) as typeof fetch;

    const view = render(
      createElement(ConfigCard, {
        status: mkStatus(),
        onSaved: () => {
          onSavedCalls += 1;
        },
        running: true,
        transitioning: false,
      })
    );
    expect(view.host.querySelector('form')!.noValidate).toBe(true);
    const httpInput = view.host.querySelector<HTMLInputElement>('[name="server-http-port"]')!;
    changeControl(httpInput, '');
    expect(httpInput.value).toBe('');
    act(() => buttonByText(view.host, 'Save & restart').click());
    expect(confirmCalls).toBe(0);
    expect(view.host.textContent).toContain('HTTP port must be an integer between 1 and 65535');

    changeControl(httpInput, '6790');
    changeControl(
      view.host.querySelector<HTMLInputElement>('[name="server-command"]')!,
      'bunqueue start --v2'
    );
    act(() => buttonByText(view.host, 'Save & restart').click());
    await settle(15);
    expect(confirmCalls).toBe(1);
    expect(onSavedCalls).toBe(1);
  });

  test('BUG #12 & PERF #3: signal forwarding, HTTPS detection, ProcessLogs windowing & caching', async () => {
    const captured: Record<string, AbortSignal | undefined> = {};
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      captured[path] = init?.signal ?? undefined;
      if (path === '/control/status') return Promise.resolve(Response.json(mkStatus()));
      if (path === '/control/logs') return Promise.resolve(Response.json({ lines: [] }));
      if (path === '/health') return new Promise<Response>(() => {});
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;
    const sc = render(createElement(ServerControl));
    await settle(20);
    expect(captured['/health']?.aborted).toBe(false);
    sc.unmount();
    expect(captured['/control/status']?.aborted).toBe(true);
    expect(captured['/health']?.aborted).toBe(true);

    const tlsStatus = mkStatus({
      runningConfig: { ...baseConfig, extraEnv: { TLS_CERT_FILE: '/certs/server.pem' } },
    });
    const consoleView = render(
      createElement(StatusConsole, {
        status: tlsStatus,
        agentBase: 'http://127.0.0.1:6800',
        transitioning: false,
        busy: null,
        onStart: () => {},
        onStop: () => {},
        onRestart: () => {},
      })
    );
    expect(consoleView.host.textContent).toContain('https://localhost:6790');

    expect(formatLogClock(Number.NaN)).toBe('—');
    const cached1 = prepareLogLine({
      seq: 9001,
      ts: 1_700_000_000_000,
      stream: 'stdout',
      line: '\u001b[31mHi\u001b[0m',
    });
    const cached2 = prepareLogLine({
      seq: 9001,
      ts: 1_700_000_000_000,
      stream: 'stdout',
      line: '\u001b[31mHi\u001b[0m',
    });
    expect(cached1).toBe(cached2);
    expect(cached1.line).toBe('Hi');
    expect(buildLogText([cached1], true)).toContain('[stdout] Hi');

    const lines = Array.from({ length: 450 }, (_, i) => ({
      seq: i + 1,
      ts: 1_700_000_000_000 + i * 1000,
      stream: 'stdout' as const,
      line: `line-${i + 1}`,
    }));
    globalThis.fetch = (() => Promise.resolve(Response.json({ lines }))) as typeof fetch;
    let copied = '';
    const prevClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          copied = text;
        },
      },
    });
    try {
      const logView = render(createElement(ProcessLogs));
      await settle(20);
      const rendered = logView.host.querySelectorAll('.whitespace-pre-wrap');
      expect(rendered.length).toBeLessThan(450);
      act(() => buttonByText(logView.host, 'older').click());
      expect(logView.host.querySelectorAll('.whitespace-pre-wrap').length).toBeGreaterThan(
        rendered.length
      );
      act(() =>
        logView.host
          .querySelector<HTMLButtonElement>('button[aria-label="Copy to clipboard"]')!
          .click()
      );
      await settle(10);
      expect(copied.split('\n')).toHaveLength(450);
    } finally {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: prevClipboard });
    }
  });
});
