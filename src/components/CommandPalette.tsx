import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import {
  mayRestoreModalFocus,
  useGlobalModalStore,
} from '@/components/dashboard/stores/globalModalStore';
import { useThemeStore } from '@/components/dashboard/stores/themeStore';
import {
  buildPaletteCommands,
  commandShortcutHint,
  filterPaletteCommands,
  type PaletteCommand,
} from './commandPaletteCommands';

/**
 * Global command palette (Cmd/Ctrl-K). Multi-token searches every navigation
 * destination (sourced from the sidebar NAV, so it stays in sync), configured
 * nodes, direct jump targets, and actions. Fully keyboard-driven: ↑/↓ to move,
 * ↵ to run, esc to close. Mounted once in AppLayout. Opens on the hotkey or a
 * `command-palette:open` window event (dispatched by the Topbar trigger).
 */

const FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

function isolateSiblings(modalRoot: HTMLElement): () => void {
  const parent = modalRoot.parentElement;
  if (!parent) return () => {};
  const siblings = Array.from(parent.children).filter(
    (node) => node !== modalRoot
  ) as HTMLElement[];
  const previous = siblings.map((node) => ({
    node,
    inert: node.inert,
    ariaHidden: node.getAttribute('aria-hidden'),
  }));
  for (const node of siblings) {
    node.inert = true;
    node.setAttribute('aria-hidden', 'true');
  }
  return () => {
    for (const { node, inert, ariaHidden } of previous) {
      node.inert = inert;
      if (ariaHidden == null) node.removeAttribute('aria-hidden');
      else node.setAttribute('aria-hidden', ariaHidden);
    }
  };
}

export function CommandPalette() {
  const open = useGlobalModalStore((state) => state.active === 'command-palette');
  const releaseModal = useGlobalModalStore((state) => state.release);
  const close = useCallback(() => releaseModal('command-palette'), [releaseModal]);

  // Open on Cmd/Ctrl-K or a window event; the hotkey also toggles it closed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const modal = useGlobalModalStore.getState();
        if (modal.active === 'command-palette') modal.release('command-palette');
        else modal.request('command-palette');
      }
    };
    const onOpen = () => useGlobalModalStore.getState().request('command-palette');
    window.addEventListener('keydown', onKey);
    window.addEventListener('command-palette:open', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('command-palette:open', onOpen);
    };
  }, []);

  if (!open) return null;
  return <CommandPaletteDialog close={close} />;
}

function CommandPaletteDialog({ close }: { close: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const toggleTheme = useThemeStore((s) => s.toggle);
  const profiles = useConnectionStore((s) => s.profiles);
  const activeProfileId = useConnectionStore((s) => s.activeProfileId);
  const activateProfile = useConnectionStore((s) => s.activateProfile);
  const shortcut = commandShortcutHint();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const commands = useMemo(
    () =>
      buildPaletteCommands({
        navigate,
        toggleTheme,
        profiles,
        activeProfileId,
        activateProfile,
      }),
    [navigate, toggleTheme, profiles, activeProfileId, activateProfile]
  );

  const filtered = useMemo(
    () => filterPaletteCommands(commands, query, navigate),
    [commands, query, navigate]
  );
  const activeIdx = Math.min(active, Math.max(0, filtered.length - 1));

  // Focus input on mount, keep keyboard focus inside, isolate siblings in
  // standalone embeds, and restore opener focus on unmount.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const restoreIsolation =
      rootRef.current && !document.getElementById('app-shell')
        ? isolateSiblings(rootRef.current)
        : () => {};
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const onModalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const activeElement = document.activeElement as HTMLElement | null;
      const inCycle = activeElement !== null && items.includes(activeElement);
      if (e.shiftKey && (!inCycle || activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inCycle || activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onModalKey);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('keydown', onModalKey);
      restoreIsolation();
      if (mayRestoreModalFocus('command-palette') && previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [close]);

  // Keep the highlighted row visible while arrowing.
  useEffect(() => {
    const item = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    if (typeof item?.scrollIntoView === 'function') {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIdx]);

  const exec = useCallback(
    (c: PaletteCommand | undefined) => {
      if (!c) return;
      // Release the command-palette modal slot first so commands that open
      // another modal surface can claim focus cleanly.
      close();
      c.run();
    },
    [close]
  );

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      exec(filtered[activeIdx]);
    }
  };

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      {/* Backdrop as a real button so click-outside dismissal is accessible. */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close command palette"
        onClick={close}
        className="fixed inset-0 bg-black/50"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-line-cyan bg-surface"
      >
        <div className="flex items-center border-b border-line bg-bg px-3.5">
          <span aria-hidden="true" className="text-xs font-bold text-accent">
            :cmd
          </span>
          <input
            ref={inputRef}
            role="combobox"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search pages, nodes, jobs, queues, or actions…"
            aria-label="Search pages and actions"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-activedescendant={
              filtered[activeIdx] ? `command-palette-option-${activeIdx}` : undefined
            }
            autoComplete="off"
            name="command-palette-search"
            className="w-full bg-transparent px-2.5 py-2.5 text-xs text-fg placeholder:text-faint focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
          />
        </div>
        <div
          ref={listRef}
          id="command-palette-results"
          role="listbox"
          className="max-h-80 overflow-y-auto overscroll-contain py-1.5"
          aria-label="Results"
        >
          {filtered.length === 0 && (
            <div role="presentation" className="px-4 py-6 text-center font-mono text-xs text-faint">
              No matches
            </div>
          )}
          {filtered.map((c, i) => (
            <div key={c.id} role="presentation">
              <button
                type="button"
                id={`command-palette-option-${i}`}
                role="option"
                aria-selected={i === activeIdx}
                tabIndex={-1}
                data-idx={i}
                onMouseEnter={() => setActive(i)}
                onClick={() => exec(c)}
                className={`flex w-full items-center justify-between gap-3 border-l-2 px-3.5 py-2 text-left font-mono text-xs transition-colors ${
                  i === activeIdx
                    ? 'border-cyan bg-surface-active text-cyan'
                    : 'border-transparent text-muted hover:text-fg'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={i === activeIdx ? 'text-cyan' : 'text-transparent'}
                  >
                    ▸
                  </span>
                  <span className="truncate">{c.label}</span>
                </span>
                <span className="shrink-0 rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[0.714rem] text-faint">
                  {c.hint}
                </span>
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-line bg-bg/60 px-3.5 py-2 font-mono text-[0.786rem] text-faint">
          <span>↑↓ navigate · ↵ open · esc close</span>
          <span className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[0.714rem] text-cyan">
            {shortcut}
          </span>
        </div>
      </div>
    </div>
  );
}
