import { useEffect, useState } from 'react';
import { useGlobalModalStore } from '@/components/dashboard/stores/globalModalStore';

function isEditable(target: EventTarget | null): boolean {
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
 * Keyboard row navigation for operational tables (`j`/`k` or `↑`/`↓` to move,
 * `Enter` to inspect, optional `d` secondary shortcut). Automatically pauses
 * when any global modal or editable field is active.
 */
export function useCyberListNav<T>({
  items,
  onInspect,
  onSecondary,
}: {
  items: readonly T[];
  onInspect?: (item: T) => void;
  onSecondary?: (item: T) => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = items.length > 0 ? Math.min(selectedIdx, items.length - 1) : 0;
  const selected = items[safeIdx] ?? null;

  useEffect(() => {
    if (items.length === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (useGlobalModalStore.getState().active !== null) return;
      if (isEditable(event.target)) return;

      if (event.key === 'ArrowDown' || event.key === 'j') {
        event.preventDefault();
        setSelectedIdx((i) => Math.min(i + 1, items.length - 1));
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        event.preventDefault();
        setSelectedIdx((i) => Math.max(i - 1, 0));
      } else if (event.key === 'Enter' && selected && onInspect) {
        const activeTag = document.activeElement?.tagName?.toUpperCase();
        if (activeTag === 'A' || activeTag === 'BUTTON') return;
        event.preventDefault();
        onInspect(selected);
      } else if (event.key === 'd' && selected && onSecondary) {
        event.preventDefault();
        onSecondary(selected);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length, onInspect, onSecondary, selected]);

  return { selectedIdx: safeIdx, selected, setSelectedIdx };
}
