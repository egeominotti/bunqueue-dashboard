import { describe, expect, test } from 'bun:test';
import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { useGlobalModalStore } from '../src/components/dashboard/stores/globalModalStore';
import { AppLayout } from '../src/components/layout/AppLayout';
import { ensureDom, settle } from './domSetup';

let navigateTo: ((to: string) => void) | null = null;

function NavigationProbe({ label }: { label: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigateTo = (to) => navigate(to);
  }, [navigate]);
  return createElement('h1', {}, label);
}

describe('app shell scroll container', () => {
  test('search-param navigation keeps the scroll offset; a new page resets it', async () => {
    ensureDom();
    useGlobalModalStore.getState().reset();
    useConnectionStore.setState({ baseUrl: 'http://server.test', token: '' });
    const previousMatchMedia = window.matchMedia;
    window.matchMedia = (() => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() =>
        root.render(
          createElement(
            MemoryRouter,
            { initialEntries: ['/jobs'] },
            createElement(
              Routes,
              {},
              createElement(
                Route,
                { path: '/', element: createElement(AppLayout) },
                createElement(Route, {
                  path: 'jobs',
                  element: createElement(NavigationProbe, { label: 'Jobs' }),
                }),
                createElement(Route, {
                  path: 'queues',
                  element: createElement(NavigationProbe, { label: 'Queues' }),
                })
              )
            )
          )
        )
      );
      await settle(10);
      const main = host.querySelector<HTMLElement>('#main');
      expect(main).not.toBeNull();
      // Absolutely positioned descendants (sr-only labels) must resolve against
      // <main>, not <body>, or they grow the document beyond the viewport.
      expect(main?.className.split(/\s+/)).toContain('relative');

      main!.scrollTop = 320;
      act(() => navigateTo?.('/jobs?state=failed&page=2'));
      await settle(5);
      expect(main!.scrollTop).toBe(320);

      act(() => navigateTo?.('/queues'));
      await settle(5);
      expect(main!.scrollTop).toBe(0);
    } finally {
      act(() => root.unmount());
      host.remove();
      window.matchMedia = previousMatchMedia;
      navigateTo = null;
    }
  });
});
