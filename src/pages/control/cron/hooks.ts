import { useEffect, useRef, useState } from 'react';
import { useScopedState } from '@/lib/useScopedState';

export function useClampedPage(pageCount: number): [number, (page: number) => void] {
  const maxPage = Math.max(0, pageCount - 1);
  const [page, setPage] = useState(0);
  if (page > maxPage) {
    setPage(maxPage);
  }
  return [Math.min(page, maxPage), setPage];
}

export function useTransientFlag(
  ms: number,
  scopeKey: string | number = 0
): {
  on: boolean;
  fire: () => void;
  reset: () => void;
} {
  const [on, setOn] = useScopedState(scopeKey, false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generation = useRef(0);
  const clear = () => {
    generation.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      generation.current += 1;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    [scopeKey]
  );
  return {
    on,
    fire: () => {
      clear();
      const currentGen = generation.current;
      setOn(true);
      timer.current = setTimeout(() => {
        timer.current = null;
        if (generation.current === currentGen) setOn(false);
      }, ms);
    },
    reset: () => {
      clear();
      setOn(false);
    },
  };
}
