import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import type { BackupRepository } from '../src/features/backups/application/BackupRepository';
import { createBackupRunnerCoordinator } from '../src/features/backups/application/backupRunnerCoordinator';
import { loadBackupSnapshot } from '../src/features/backups/application/backupSnapshot';
import {
  BACKUP_TIMEOUT_MS,
  bqBackupRepository,
} from '../src/features/backups/infrastructure/bqBackupRepository';
import { BackupList } from '../src/features/backups/ui/BackupList';
import { BackupOperationsPanel } from '../src/features/backups/ui/BackupOperationsPanel';
import { ensureDom, settle } from './domSetup';

ensureDom();

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;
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
  AbortSignal.timeout = realTimeout;
  useConnectionStore.setState({
    baseUrl: '/api',
    agentBaseUrl: '',
    token: '',
    agentToken: '',
    refreshMs: 3000,
  });
});

describe('Batch H — S3BackupPro / backups fixes and pagination', () => {
  test('BUG #3 & #4: timeout is 125s and loadBackupSnapshot forwards signal & bails before list()', async () => {
    expect(BACKUP_TIMEOUT_MS).toBe(125_000);
    const timeouts: number[] = [];
    AbortSignal.timeout = ((ms: number) => {
      timeouts.push(ms);
      return realTimeout(ms);
    }) as typeof AbortSignal.timeout;
    globalThis.fetch = (() =>
      Promise.resolve(
        Response.json({ ok: true, result: { success: true, message: 'done' } })
      )) as typeof fetch;
    await bqBackupRepository.backupNow();
    await bqBackupRepository.capture!().backupNow();
    expect(timeouts).toEqual([125_000, 125_000]);

    const seenSignals: Record<string, AbortSignal | undefined> = {};
    let listCalls = 0;
    const controller = new AbortController();
    const repository: BackupRepository = {
      restoreContext: async (signal) => {
        seenSignals.restoreContext = signal;
        return { serverStatus: 'stopped', database: null };
      },
      status: async (signal) => {
        seenSignals.status = signal;
        controller.abort(new Error('cancelled mid-snapshot'));
        return {
          success: true,
          message: 'ok',
          data: { enabled: true, bucket: 'b', endpoint: 'S3', interval: '6h', retention: '7' },
        };
      },
      list: async (signal) => {
        listCalls += 1;
        seenSignals.list = signal;
        return { success: true, message: 'ok', data: [] };
      },
      backupNow: async () => ({ success: true, message: 'ok' }),
      restore: async () => ({ success: true, message: 'ok' }),
      configure: async () => ({ configured: true, enabled: true }),
    };
    await expect(
      loadBackupSnapshot(repository, createBackupRunnerCoordinator(), controller.signal)
    ).rejects.toThrow();
    expect(seenSignals.restoreContext).toBe(controller.signal);
    expect(seenSignals.status).toBe(controller.signal);
    expect(listCalls).toBe(0);
  });

  test('PERF #5: BackupOperationsPanel & BackupList paginate 25 rows per page', async () => {
    expect((BackupList as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo')
    );
    const backups = Array.from({ length: 60 }, (_, i) => ({
      key: `backups/snap-${String(i + 1).padStart(3, '0')}.db`,
      size: '1 MB',
      date: '2026-08-15T12:00:00.000Z',
    }));
    const repository: BackupRepository = {
      status: async () => ({
        success: true,
        message: 'ok',
        data: { enabled: true, bucket: 'prod', endpoint: 'S3', interval: '6h', retention: '7' },
      }),
      list: async () => ({ success: true, message: 'ok', data: backups }),
      backupNow: async () => ({ success: true, message: 'ok' }),
      restore: async () => ({ success: true, message: 'ok' }),
      configure: async () => ({ configured: true, enabled: true }),
      restoreContext: async () => ({ serverStatus: 'stopped', database: null }),
    };
    const view = render(
      createElement(BackupOperationsPanel, { pollIntervalMs: 60_000, repository })
    );
    await settle(20);
    expect(view.host.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(view.host.textContent).not.toContain('backups/snap-026.db');
    act(() => buttonByText(view.host, 'Next').click());
    expect(view.host.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(view.host.textContent).toContain('backups/snap-026.db');
  });
});
