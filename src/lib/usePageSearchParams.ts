import { useCallback, useLayoutEffect, useRef } from 'react';
import { type SetURLSearchParams, useHref, useLocation, useSearchParams } from 'react-router';

/**
 * `useSearchParams` for page state that also changes on its own, such as a row
 * selected after a refresh. A page stays mounted while the next one is loading; a
 * change made then would navigate back to it, so it is dropped.
 */
export function usePageSearchParams(): [URLSearchParams, SetURLSearchParams] {
  const [params, setParams] = useSearchParams();
  const address = useHref(useLocation().pathname);
  // The address bar moves on before the page does. Compare them only when this
  // router drives the address bar, which a router kept in memory does not.
  const inAddressBar = useRef(false);
  useLayoutEffect(() => {
    inAddressBar.current = window.location.pathname === address;
  }, [address]);
  const setWhileShown = useCallback<SetURLSearchParams>(
    (next, options) => {
      const leaving = inAddressBar.current && window.location.pathname !== address;
      if (!leaving) setParams(next, options);
    },
    [address, setParams]
  );
  return [params, setWhileShown];
}
