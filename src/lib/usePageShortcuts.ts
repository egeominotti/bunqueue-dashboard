import { type RefObject, useEffect, useRef } from 'react';
import { useGlobalModalStore } from '@/components/dashboard/stores/globalModalStore';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable === true) return true;
  return typeof el.closest === 'function' && el.closest('[contenteditable="true"]') !== null;
}

/**
 * Page-level keyboard ergonomics:
 * - `/` focuses the primary filter/search input when no modal or editable field is active.
 * - `r` invokes the page refresh handler when provided.
 */
export function usePageShortcuts({
  searchRef,
  onRefresh,
}: {
  searchRef?: RefObject<HTMLInputElement | null>;
  onRefresh?: () => void;
}) {
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (useGlobalModalStore.getState().active !== null) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === '/' && searchRef?.current) {
        event.preventDefault();
        searchRef.current.focus();
        searchRef.current.select?.();
        return;
      }
      if ((event.key === 'r' || event.key === 'R') && !event.shiftKey && refreshRef.current) {
        event.preventDefault();
        refreshRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchRef]);
}
