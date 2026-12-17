import { afterEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ErrorState, isUnreachableError } from '../src/components/ui/feedback';
import { ensureDom } from './domSetup';

ensureDom();
const undo: Array<() => void> = [];
afterEach(() => {
  for (const fn of undo.splice(0).reverse()) fn();
});

function render(error: Error) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  undo.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(createElement(MemoryRouter, null, createElement(ErrorState, { error }))));
  return host;
}

const PROXY_DOWN = 'bunqueue unreachable at http://127.0.0.1:6790 (connection refused)';

describe('ErrorState when Bunqueue does not answer', () => {
  test('recognises the dashboard proxy 502 message', () => {
    expect(isUnreachableError(new Error(PROXY_DOWN))).toBe(true);
    expect(
      isUnreachableError(new Error('bunqueue unreachable at http://q:6790 (host not found)'))
    ).toBe(true);
    expect(isUnreachableError(new Error('Queue not found'))).toBe(false);
  });

  test('says what is wrong instead of a generic failure, with both ways out', () => {
    const host = render(new Error(PROXY_DOWN));
    expect(host.textContent).toContain("Can't reach Bunqueue");
    expect(host.textContent).not.toContain('Something went wrong');
    expect(host.textContent).toContain(PROXY_DOWN);
    const links = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/server', '/settings']);
  });

  test('keeps the generic title for every other error', () => {
    const host = render(new Error('Bad input'));
    expect(host.textContent).toContain('Something went wrong');
    expect(host.querySelectorAll('a')).toHaveLength(0);
  });
});
