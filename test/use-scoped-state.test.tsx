import { describe, expect, it } from 'bun:test';
import { act } from 'react';
import { useScopedState } from '@/lib/useScopedState';
import { renderHook } from './domSetup';

describe('useScopedState', () => {
  it('synchronously resets value on scope change without an extra effect render', () => {
    const observed: string[] = [];

    const hook = renderHook(
      ({ scope }: { scope: string }) => {
        const pair = useScopedState(scope, 'idle');
        observed.push(`${scope}:${pair[0]}`);
        return pair;
      },
      { scope: 'a' }
    );

    try {
      expect(hook.result.current[0]).toBe('idle');

      act(() => hook.result.current[1]('busy'));
      expect(hook.result.current[0]).toBe('busy');

      act(() => hook.result.current[1]((prev) => `${prev}!`));
      expect(hook.result.current[0]).toBe('busy!');

      // No-op update keeps the exact same value and bails out without cascading.
      act(() => hook.result.current[1]('busy!'));
      expect(hook.result.current[0]).toBe('busy!');
      const countAfterBailout = observed.length;
      act(() => hook.result.current[1]('busy!'));
      expect(observed.length).toBe(countAfterBailout);

      // Scope change resets on the very same render — never renders "b:busy!".
      hook.rerender({ scope: 'b' });
      expect(hook.result.current[0]).toBe('idle');
      expect(observed).not.toContain('b:busy!');

      // Functional update on the new scope starts from initial, not previous scope.
      act(() => hook.result.current[1]((prev) => `${prev}-b`));
      expect(hook.result.current[0]).toBe('idle-b');
    } finally {
      hook.unmount();
    }
  });
});
