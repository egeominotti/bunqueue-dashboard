import { describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { DiscoveryFilters } from '../src/features/discovery/DiscoveryFilters';
import type { DiscoveryQuery } from '../src/features/discovery/model';
import { ensureDom, settle } from './domSetup';

function typeInto(input: HTMLInputElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, value);
    const key = Object.getOwnPropertyNames(input).find((name) => name.startsWith('__reactProps$'))!;
    (input as unknown as Record<string, { onChange?: (event: unknown) => void }>)[key].onChange?.({
      target: input,
      currentTarget: input,
    });
  });
}

describe('discovery filter debounce', () => {
  test('a query committed while another field is debouncing does not drop that field', async () => {
    ensureDom();
    const committed: DiscoveryQuery[] = [];
    const onChange = (next: DiscoveryQuery) => committed.push(next);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => root.render(createElement(DiscoveryFilters, { query: {}, onChange })));
      const priority = host.querySelectorAll('input')[2] as HTMLInputElement;
      typeInto(priority, '2');
      // The text field's blur commit reaches the URL (and this prop) only after
      // the operator has already typed into Min priority.
      act(() =>
        root.render(createElement(DiscoveryFilters, { query: { text: 'invoice' }, onChange }))
      );
      await settle(320);
      expect(committed.at(-1)).toMatchObject({ text: 'invoice', minPriority: 2 });
      expect(priority.value).toBe('2');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  test('unmount still cancels a pending debounce', async () => {
    ensureDom();
    const committed: DiscoveryQuery[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        createElement(DiscoveryFilters, { query: {}, onChange: (next) => committed.push(next) })
      )
    );
    typeInto(host.querySelectorAll('input')[0] as HTMLInputElement, 'late');
    act(() => root.unmount());
    host.remove();
    await settle(320);
    expect(committed).toEqual([]);
  });
});
