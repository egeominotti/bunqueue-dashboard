import { type Dispatch, type SetStateAction, useCallback, useState } from 'react';

/**
 * State whose value synchronously resets to `initial` whenever `scope` changes,
 * eliminating stale-frame flashes and cascading `useEffect` reset renders.
 */
export function useScopedState<T>(
  scope: string | number,
  initial: T
): [T, Dispatch<SetStateAction<T>>] {
  const [entry, setEntry] = useState<{ scope: string | number; value: T }>({
    scope,
    value: initial,
  });
  if (!Object.is(entry.scope, scope)) {
    setEntry({ scope, value: initial });
  }
  const value = Object.is(entry.scope, scope) ? entry.value : initial;

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (next) => {
      setEntry((prev) => {
        const base = Object.is(prev.scope, scope) ? prev.value : initial;
        const resolved = typeof next === 'function' ? (next as (current: T) => T)(base) : next;
        if (Object.is(prev.scope, scope) && Object.is(prev.value, resolved)) return prev;
        return { scope, value: resolved };
      });
    },
    [scope, initial]
  );

  return [value, setValue];
}
