import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { useDisplayStore } from '../src/components/dashboard/stores/displayStore';
import { StatusFooter } from '../src/components/layout/StatusFooter';
import {
  displayTimeZoneLabel,
  getDisplayTimeZone,
  isDisplayTimeZone,
  localTimeZoneName,
  setDisplayTimeZone,
  zonedFormatter,
} from '../src/lib/displayTimeZone';
import { formatDateTime } from '../src/lib/format';
import { formatLogClock, prepareLogLine } from '../src/pages/control/server/processLogsModel';
import { AppearanceCard } from '../src/pages/settings/AppearanceCard';
import { ensureDom } from './domSetup';

const STORAGE_KEY = 'bq-dash-display';
// 2026-01-02 03:04:05.678 UTC
const AT = Date.UTC(2026, 0, 2, 3, 4, 5, 678);

function reset() {
  globalThis.localStorage.removeItem(STORAGE_KEY);
  useDisplayStore.setState({ timeZone: 'local' });
  setDisplayTimeZone('local');
}

function mount(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(element));
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

beforeEach(() => {
  ensureDom();
  reset();
});
afterEach(reset);

describe('display time zone', () => {
  test('accepts only local and utc, and falls back to local', () => {
    expect(isDisplayTimeZone('utc')).toBe(true);
    expect(isDisplayTimeZone('local')).toBe(true);
    expect(isDisplayTimeZone('Europe/Rome')).toBe(false);
    expect(isDisplayTimeZone(undefined)).toBe(false);
    setDisplayTimeZone('bogus' as never);
    expect(getDisplayTimeZone()).toBe('local');
  });

  test('labels UTC explicitly and the local zone by its IANA name', () => {
    expect(displayTimeZoneLabel('utc')).toBe('UTC');
    expect(displayTimeZoneLabel('local')).toBe(localTimeZoneName());
    expect(localTimeZoneName().length).toBeGreaterThan(0);
  });

  test('a zoned formatter follows the preference at call time', () => {
    const clock = zonedFormatter('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    setDisplayTimeZone('utc');
    expect(clock().format(AT)).toBe('03:04');
    const utcInstance = clock();
    setDisplayTimeZone('local');
    expect(clock()).not.toBe(utcInstance);
    setDisplayTimeZone('utc');
    expect(clock()).toBe(utcInstance);
  });

  test('formatDateTime and the process log clock render in UTC when asked', () => {
    setDisplayTimeZone('utc');
    expect(formatDateTime(AT)).toContain('03:04:05');
    expect(formatDateTime(AT)).toContain('02/01/2026');
    expect(formatLogClock(AT)).toBe('03:04:05.678');
  });

  test('cached log lines are reformatted after the clock changes', () => {
    const entry = { seq: 9_000_001, ts: AT, stream: 'stdout' as const, line: 'ready' };
    setDisplayTimeZone('utc');
    const utcLine = prepareLogLine(entry);
    expect(utcLine.time).toBe('03:04:05.678');
    expect(prepareLogLine(entry)).toBe(utcLine);
    setDisplayTimeZone('local');
    const localLine = prepareLogLine(entry);
    expect(localLine).not.toBe(utcLine);
    expect(localLine.zone).toBe('local');
    expect(localLine.time).toBe(formatLogClock(AT));
  });
});

describe('display preference store', () => {
  test('setTimeZone updates the shared clock and persists without secrets', () => {
    useDisplayStore.getState().setTimeZone('utc');
    expect(getDisplayTimeZone()).toBe('utc');
    const stored = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '{}');
    expect(stored).toEqual({ state: { timeZone: 'utc' }, version: 1 });
    useDisplayStore.getState().setTimeZone('mars' as never);
    expect(useDisplayStore.getState().timeZone).toBe('local');
  });

  test('rehydration applies a stored zone and ignores unknown values', async () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { timeZone: 'utc' }, version: 1 })
    );
    await useDisplayStore.persist.rehydrate();
    expect(useDisplayStore.getState().timeZone).toBe('utc');
    expect(getDisplayTimeZone()).toBe('utc');

    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { timeZone: 'mars' }, version: 1 })
    );
    await useDisplayStore.persist.rehydrate();
    expect(useDisplayStore.getState().timeZone).toBe('local');
  });
});

describe('time zone controls', () => {
  test('Settings › Appearance switches the clock to UTC', () => {
    const view = mount(createElement(AppearanceCard));
    try {
      const select = view.host.querySelector<HTMLSelectElement>('select[name="time-zone"]');
      expect(select).not.toBeNull();
      expect(select?.value).toBe('local');
      expect(select?.textContent).toContain(`Local (${localTimeZoneName()})`);
      act(() => {
        (select as HTMLSelectElement).value = 'utc';
        select?.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
      expect(useDisplayStore.getState().timeZone).toBe('utc');
      expect(getDisplayTimeZone()).toBe('utc');
    } finally {
      view.unmount();
    }
  });

  test('the status bar names the active clock', () => {
    useDisplayStore.getState().setTimeZone('utc');
    const view = mount(createElement(MemoryRouter, null, createElement(StatusFooter)));
    try {
      const marker = view.host.querySelector('[title^="Timestamps use this clock"]');
      expect(marker?.textContent).toBe('UTC');
    } finally {
      view.unmount();
    }
  });
});
