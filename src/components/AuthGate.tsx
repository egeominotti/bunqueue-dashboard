import { type FormEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  getAgentAuthHeaders,
  getAgentBaseUrl,
  getAuthHeaders,
  getBaseUrl,
  useConnectionStore,
} from '@/components/dashboard/stores/connectionStore';
import {
  mayRestoreModalFocus,
  useGlobalModalStore,
} from '@/components/dashboard/stores/globalModalStore';

type AuthScope = 'server' | 'agent';
type AuthRequiredDetail = { scope?: AuthScope; auth?: string; target?: string };
interface AuthIdentity {
  scope: AuthScope;
  auth?: string;
  target: string;
}

const FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

function currentAuthIdentity(scope: AuthScope): AuthIdentity {
  return {
    scope,
    auth: scope === 'agent' ? getAgentAuthHeaders().Authorization : getAuthHeaders().Authorization,
    target: scope === 'agent' ? getAgentBaseUrl() : getBaseUrl(),
  };
}

function sameAuthIdentity(a: AuthIdentity | null, b: AuthIdentity): boolean {
  return a?.scope === b.scope && a.auth === b.auth && a.target === b.target;
}

function useAuthModalFocus(
  visible: boolean,
  dialogRef: RefObject<HTMLFormElement | null>,
  inputRef: RefObject<HTMLInputElement | null>
) {
  useEffect(() => {
    if (!visible) return;
    const opener = document.activeElement as HTMLElement | null;
    const background = document.getElementById('app-shell')
      ? []
      : ['app-nav', 'app-content']
          .map((id) => document.getElementById(id))
          .filter((el): el is HTMLElement => el !== null);
    const prev = background.map((el) => ({
      el,
      inert: el.inert,
      ariaHidden: el.getAttribute('aria-hidden'),
    }));
    for (const el of background) {
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
    }
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = dialogRef.current
        ? Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        : [];
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const [first, last] = [items[0], items[items.length - 1]];
      const active = document.activeElement as HTMLElement | null;
      const inCycle = active !== null && items.includes(active);
      if (event.shiftKey && (!inCycle || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inCycle || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
      for (const { el, inert, ariaHidden } of prev) {
        el.inert = inert;
        if (ariaHidden === null) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', ariaHidden);
      }
      if (mayRestoreModalFocus('authentication') && opener?.isConnected) opener.focus();
    };
  }, [visible, dialogRef, inputRef]);
}

/**
 * Token lock screen. When any API call gets a 401, a scoped `auth:required`
 * window event prompts for the matching server bearer token or control-agent
 * AGENT_TOKEN. Stores the token in session-only memory and dismisses
 * optimistically; if still rejected, the next poll re-locks.
 */
export function AuthGate() {
  const [challenge, setChallenge] = useState<AuthIdentity | null>(null);
  const [value, setValue] = useState('');
  const setToken = useConnectionStore((s) => s.setToken);
  const setAgentToken = useConnectionStore((s) => s.setAgentToken);
  const { pathname } = useLocation();
  const isSettingsRoute = pathname.replace(/\/+$/, '').toLowerCase() === '/settings';
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const acceptedIdentity = useRef<AuthIdentity | null>(null);
  const queuedScopeRef = useRef<AuthIdentity | null>(null);
  const suppressedOnSettingsRef = useRef<AuthIdentity | null>(null);
  const onSettingsRef = useRef(isSettingsRoute);
  const draft = useRef<{ identity: AuthIdentity; value: string } | null>(null);
  const isActiveModal = useGlobalModalStore((state) => state.active === 'authentication');
  const visible = challenge !== null && isActiveModal;

  const openChallenge = useCallback((identity: AuthIdentity) => {
    draft.current = null;
    acceptedIdentity.current = identity;
    setValue('');
    useGlobalModalStore.getState().request('authentication');
    setChallenge(identity);
    window.dispatchEvent(new window.Event('auth:gate-opened'));
  }, []);

  const dismiss = useCallback(
    (presentQueued: boolean) => {
      acceptedIdentity.current = null;
      draft.current = null;
      setValue('');
      const queued = presentQueued ? queuedScopeRef.current : null;
      queuedScopeRef.current = null;
      if (
        queued &&
        sameAuthIdentity(queued, currentAuthIdentity(queued.scope)) &&
        !(onSettingsRef.current && sameAuthIdentity(suppressedOnSettingsRef.current, queued))
      ) {
        openChallenge(queued);
        return;
      }
      setChallenge(null);
      useGlobalModalStore.getState().release('authentication');
    },
    [openChallenge]
  );

  useEffect(() => {
    onSettingsRef.current = isSettingsRoute;
    if (!isSettingsRoute) suppressedOnSettingsRef.current = null;
  }, [isSettingsRoute]);

  useEffect(
    () =>
      useConnectionStore.subscribe(() => {
        const suppressed = suppressedOnSettingsRef.current;
        if (suppressed && !sameAuthIdentity(suppressed, currentAuthIdentity(suppressed.scope))) {
          suppressedOnSettingsRef.current = null;
        }
        const active = acceptedIdentity.current;
        if (active && !sameAuthIdentity(active, currentAuthIdentity(active.scope))) {
          dismiss(true);
        }
      }),
    [dismiss]
  );

  useEffect(() => {
    const onAuth = (e: Event) => {
      const detail = (e as CustomEvent<AuthRequiredDetail>).detail;
      if (detail?.scope !== 'server' && detail?.scope !== 'agent') return;
      const next = currentAuthIdentity(detail.scope);
      if (detail.auth !== next.auth || detail.target !== next.target) return;
      if (onSettingsRef.current && sameAuthIdentity(suppressedOnSettingsRef.current, next)) return;
      const active = acceptedIdentity.current;
      if (active && sameAuthIdentity(active, next)) {
        useGlobalModalStore.getState().request('authentication');
        setChallenge(next);
        window.dispatchEvent(new window.Event('auth:gate-opened'));
        return;
      }
      if (
        active &&
        active.scope !== next.scope &&
        sameAuthIdentity(active, currentAuthIdentity(active.scope))
      ) {
        queuedScopeRef.current = next;
        return;
      }
      if (queuedScopeRef.current?.scope === next.scope) queuedScopeRef.current = null;
      openChallenge(next);
    };
    window.addEventListener('auth:required', onAuth);
    return () => window.removeEventListener('auth:required', onAuth);
  }, [openChallenge]);

  useEffect(() => () => useGlobalModalStore.getState().release('authentication'), []);
  useAuthModalFocus(visible, dialogRef, inputRef);

  if (!visible) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const identity = acceptedIdentity.current;
    const currentDraft = draft.current;
    if (
      !identity ||
      !currentDraft ||
      !sameAuthIdentity(currentDraft.identity, identity) ||
      !sameAuthIdentity(identity, currentAuthIdentity(identity.scope))
    ) {
      dismiss(true);
      return;
    }
    const nextToken = currentDraft.value.trim();
    if (!nextToken) return;
    acceptedIdentity.current = null;
    draft.current = null;
    if (identity.scope === 'agent') setAgentToken(nextToken);
    else setToken(nextToken);
    dismiss(true);
  };

  const openSettings = () => {
    suppressedOnSettingsRef.current = acceptedIdentity.current;
    dismiss(false);
  };

  const { scope, target } = challenge;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]">
      <form
        ref={dialogRef}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label="Authentication required"
        className="w-full max-w-sm rounded-lg border border-line-cyan bg-surface p-5 shadow-2xl"
      >
        <div className="mb-2 flex items-center gap-2 font-mono text-xs text-accent">
          <span aria-hidden="true">(\(\</span>
          <span className="uppercase tracking-wider">bunqueue auth</span>
        </div>
        <h2 className="font-mono text-base font-semibold text-fg">Authentication required</h2>
        {scope === 'agent' ? (
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            The control agent at <span className="break-all font-mono text-cyan">{target}</span>{' '}
            rejected the request (401). Enter its{' '}
            <span className="font-mono text-fg">AGENT_TOKEN</span> to continue.
          </p>
        ) : (
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            The server at <span className="break-all font-mono text-cyan">{target}</span> rejected
            the request (401). Enter its bearer token to continue.
          </p>
        )}
        <input
          ref={inputRef}
          type="password"
          value={value}
          onInput={(e) => {
            const nextValue = e.currentTarget.value;
            setValue(nextValue);
            const identity = acceptedIdentity.current;
            draft.current = identity ? { identity, value: nextValue } : null;
          }}
          placeholder={scope === 'agent' ? 'AGENT_TOKEN' : 'Bearer token'}
          aria-label={scope === 'agent' ? 'Agent token' : 'Bearer token'}
          name={scope === 'agent' ? 'agent-token' : 'server-token'}
          autoComplete="current-password"
          className="mt-4 w-full rounded-md border border-line bg-surface-2 px-3 py-2 font-mono text-sm text-fg outline-none placeholder:text-faint focus-visible:border-line-cyan focus-visible:ring-2 focus-visible:ring-cyan/50"
        />
        <div className="mt-4 flex items-center justify-between gap-3">
          <Link
            to="/settings"
            onClick={openSettings}
            className="font-mono text-xs text-muted underline-offset-2 hover:text-cyan hover:underline"
          >
            Open Settings instead
          </Link>
          <button
            type="submit"
            disabled={!value.trim()}
            className="rounded-md bg-accent px-4 py-1.5 font-mono text-xs font-semibold text-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 disabled:opacity-50"
          >
            Unlock
          </button>
        </div>
      </form>
    </div>
  );
}
