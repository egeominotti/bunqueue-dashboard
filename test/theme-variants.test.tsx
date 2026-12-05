import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { buildPaletteCommands } from '../src/components/commandPaletteCommands';
import {
  migrateStoredTheme,
  nextTheme,
  THEMES,
  useThemeStore,
} from '../src/components/dashboard/stores/themeStore';
import { ThemeSwitcher } from '../src/components/layout/ThemeSwitcher';
import { ensureDom } from './domSetup';

const STORAGE_KEY = 'bq-dash-theme';

function reset() {
  globalThis.localStorage.removeItem(STORAGE_KEY);
  useThemeStore.setState({ theme: 'cyber' });
  document.documentElement.dataset.theme = 'cyber';
  document.documentElement.style.colorScheme = 'dark';
}

beforeEach(() => {
  ensureDom();
  reset();
});
afterEach(reset);

describe('theme variants', () => {
  test('cycle order is cyber, dark, light and back', () => {
    expect(THEMES.map((option) => option.id)).toEqual(['cyber', 'dark', 'light']);
    expect(nextTheme('cyber')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
    expect(nextTheme('light')).toBe('cyber');
  });

  test('a v1 "dark" preference meant the cyber look and stays on it', () => {
    expect(migrateStoredTheme('dark', 1)).toBe('cyber');
    expect(migrateStoredTheme('dark', undefined)).toBe('cyber');
    expect(migrateStoredTheme('light', 1)).toBe('light');
    expect(migrateStoredTheme('dark', 2)).toBe('dark');
    expect(migrateStoredTheme('neon', 2)).toBe('cyber');
  });

  test('rehydrating a v1 blob keeps cyber and rewrites it as v2', async () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { theme: 'dark' }, version: 1 })
    );
    await useThemeStore.persist.rehydrate();
    expect(useThemeStore.getState().theme).toBe('cyber');
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) as string)).toEqual({
      state: { theme: 'cyber' },
      version: 2,
    });
  });

  test('the graphite dark theme is applied with a dark color scheme', () => {
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    useThemeStore.getState().setTheme('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  test('ThemeSwitcher shows every theme and marks the active one', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<ThemeSwitcher />));
    try {
      const group = host.querySelector('[role="group"]');
      expect(group?.getAttribute('aria-label')).toBe('Theme switcher');
      const buttons = [...host.querySelectorAll('button')];
      expect(buttons.map((b) => b.textContent)).toEqual(['Cyber', 'Dark', 'Light']);
      expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
        'false',
      ]);
      act(() => buttons[1]?.click());
      expect(useThemeStore.getState().theme).toBe('dark');
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(buttons[1]?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  test('the command palette offers one command per theme and marks the active one', () => {
    const chosen: string[] = [];
    const commands = buildPaletteCommands({
      navigate: () => {},
      theme: 'dark',
      setTheme: (theme) => chosen.push(theme),
      profiles: [],
      activeProfileId: '',
      activateProfile: () => false,
    });
    const themeCommands = commands.filter((command) => command.id.startsWith('theme:'));
    expect(themeCommands.map((command) => [command.label, command.hint])).toEqual([
      ['Theme: Cyber', 'Theme'],
      ['Theme: Dark', 'Active'],
      ['Theme: Light', 'Theme'],
    ]);
    themeCommands[2]?.run();
    expect(chosen).toEqual(['light']);
  });
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function themeTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], (m[2] ?? '').trim()])
  );
}

describe('theme palettes', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const palettes = {
    cyber: themeTokens(css, '[data-theme="cyber"]'),
    dark: themeTokens(css, '[data-theme="dark"]'),
    light: themeTokens(css, '[data-theme="light"]'),
  };

  test('every theme defines the same tokens', () => {
    const keys = Object.keys(palettes.cyber).sort();
    expect(keys.length).toBeGreaterThan(15);
    expect(Object.keys(palettes.dark).sort()).toEqual(keys);
    expect(Object.keys(palettes.light).sort()).toEqual(keys);
  });

  test('text and status tokens clear WCAG AA on every surface in every theme', () => {
    const failures: string[] = [];
    for (const [name, tokens] of Object.entries(palettes)) {
      for (const fg of [
        'text',
        'text-muted',
        'text-faint',
        'accent',
        'cyan',
        'success',
        'warning',
        'danger',
      ]) {
        for (const bg of ['bg', 'surface', 'surface-2', 'sidebar']) {
          const ratio = contrast(tokens[fg] ?? '', tokens[bg] ?? '');
          if (ratio < 4.5) failures.push(`${name}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
        }
      }
      for (const [fg, bg] of [
        ['accent-fg', 'accent'],
        ['cyan-fg', 'cyan'],
      ] as const) {
        const ratio = contrast(tokens[fg] ?? '', tokens[bg] ?? '');
        if (ratio < 4.5) failures.push(`${name}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
