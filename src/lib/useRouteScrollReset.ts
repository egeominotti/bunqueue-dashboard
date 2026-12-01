import { type RefObject, useLayoutEffect } from 'react';

/** Reset the app's inner scroll container after every router navigation. */
export function useRouteScrollReset(
  scrollRef: RefObject<HTMLElement | null>,
  navigationKey: string
): void {
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    element.scrollLeft = 0;
  }, [navigationKey, scrollRef]);
}
