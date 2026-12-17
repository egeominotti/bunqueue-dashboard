import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { BackupRepository } from '../src/features/backups/application/BackupRepository';
import { classifyBackupErrors } from '../src/features/backups/domain/backupAvailability';
import { BackupOperationsPanel } from '../src/features/backups/ui/BackupOperationsPanel';
import { ensureDom, settle } from './domSetup';

ensureDom();
const mounted = new Set<() => void>();
afterEach(() => {
  for (const unmount of mounted) unmount();
  mounted.clear();
});

const NOT_CONFIGURED =
  'S3 configuration invalid:\n  - S3_ACCESS_KEY_ID is required\n  - S3_SECRET_ACCESS_KEY is required\n  - S3_BUCKET is required';
const EXTERNAL =
  'Server lifecycle is disabled in external mode (BUNQUEUE_MANAGED=0); manage this broker with its external supervisor';

function failing(message: string): BackupRepository {
  const fail = async () => {
    throw new Error(message);
  };
  return {
    status: fail,
    list: fail,
    backupNow: async () => ({ success: true, message: 'ok' }),
    restore: async () => ({ success: true, message: 'ok' }),
    configure: async () => ({ configured: true, enabled: true }),
    restoreContext: async () => ({ serverStatus: 'running' }),
  };
}

async function renderPanel(
  repository: BackupRepository,
  environmentText = 'S3_BACKUP_ENABLED=false'
) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  mounted.add(() => act(() => root.unmount()));
  act(() => root.render(createElement(BackupOperationsPanel, { repository, environmentText })));
  await settle(5);
  return host;
}

const buttonNamed = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label)
  ) as HTMLButtonElement;

describe('classifyBackupErrors', () => {
  test('recognises a server with no S3 settings and lists what is missing', () => {
    expect(classifyBackupErrors([NOT_CONFIGURED])).toEqual({
      kind: 'not-configured',
      missing: ['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_BUCKET'],
    });
  });

  test('recognises attach mode', () => {
    expect(classifyBackupErrors([EXTERNAL])).toEqual({ kind: 'external' });
  });

  test('leaves real failures alone', () => {
    expect(classifyBackupErrors([])).toBeNull();
    expect(
      classifyBackupErrors(['S3 configuration invalid:\n  - S3_REGION must be a region'])
    ).toBeNull();
    expect(classifyBackupErrors([NOT_CONFIGURED, 'Access Denied'])).toBeNull();
  });
});

describe('S3 backup panel setup states', () => {
  test('an unconfigured server gets setup guidance, not an error, and no Backup now', async () => {
    const host = await renderPanel(failing(NOT_CONFIGURED));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    const notice = host.querySelector('[role="status"]');
    expect(notice?.textContent).toContain('S3 backups are not set up on this server yet');
    expect(notice?.textContent).toContain('S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET');
    expect(host.textContent).not.toContain('could not be listed');
    expect(host.textContent).not.toContain('No backup objects returned');
    expect(buttonNamed(host, 'Backup now').disabled).toBe(true);
    expect(buttonNamed(host, 'Apply configuration').disabled).toBe(false);
  });

  test('attach mode explains the limit and disables actions the agent refuses', async () => {
    const host = await renderPanel(failing(EXTERNAL));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('attached to a Bunqueue');
    expect(buttonNamed(host, 'Backup now').disabled).toBe(true);
    expect(buttonNamed(host, 'Apply configuration').disabled).toBe(true);
  });

  test('a real failure is still shown as an error', async () => {
    const host = await renderPanel(failing('Access Denied'));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Access Denied');
    expect(buttonNamed(host, 'Backup now').disabled).toBe(false);
  });
});
