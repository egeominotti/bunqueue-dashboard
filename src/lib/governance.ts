import { useSyncExternalStore } from 'react';
import {
  getAgentBaseUrl,
  getBaseUrl,
  useConnectionStore,
} from '@/components/dashboard/stores/connectionStore';
import { toast } from '@/components/dashboard/stores/toastStore';
import { READ_ONLY_ERROR, READ_ONLY_META_NAME } from '../../shared/governancePolicy';

export {
  type AuditEntry,
  type AuditOutcome,
  describeAuditAction,
  isMutatingRequest,
  READ_ONLY_ERROR,
} from '../../shared/governancePolicy';

let readOnlyOverride: boolean | null = null;
// Bases whose server answered a change with `403 { readOnly: true }`. The Docker
// image cannot announce the mode in index.html, so its first refusal does. Kept
// per base: switching to another fleet profile must not inherit the mode.
const reportedBases = new Set<string>();
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/**
 * True when the dashboard server runs with DASHBOARD_READ_ONLY. The server
 * enforces it (403 on every change); the browser only uses it to explain the
 * mode up front instead of letting an operator fill a form that cannot succeed.
 * Without `base` it answers for the active connection (server and agent).
 */
export function isReadOnlyDashboard(base?: string): boolean {
  if (readOnlyOverride !== null) return readOnlyOverride;
  if (base === undefined) {
    if (reportedBases.has(getBaseUrl()) || reportedBases.has(getAgentBaseUrl())) return true;
  } else if (reportedBases.has(base)) {
    return true;
  }
  if (typeof document === 'undefined') return false;
  return (
    document.querySelector(`meta[name="${READ_ONLY_META_NAME}"]`)?.getAttribute('content') ===
    'true'
  );
}

/** Called by the transport when a server refuses a change because of read-only mode. */
export function markReadOnlyFromServer(base: string): void {
  if (reportedBases.has(base)) return;
  reportedBases.add(base);
  notify();
}

const currentMode = () => isReadOnlyDashboard();

/** Reactive read of the mode for components (banner, chip); follows profile switches. */
export function useReadOnlyDashboard(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const unsubscribe = useConnectionStore.subscribe(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },
    currentMode,
    currentMode
  );
}

/** Test hook: force the mode (`null` returns to the server's signals). */
export function setReadOnlyDashboardForTests(value: boolean | null): void {
  readOnlyOverride = value;
  if (value === null) reportedBases.clear();
  notify();
}

let lastNotice = 0;

/** One toast per burst, so a double click does not stack identical notices. */
export function notifyReadOnly(now = Date.now()): void {
  if (now - lastNotice < 1500) return;
  lastNotice = now;
  toast.info('Read-only mode', READ_ONLY_ERROR);
}

/**
 * Confirmation for state-changing actions. In read-only mode it refuses up front
 * (no dialog for a change the server would reject); otherwise it is the native
 * confirm prompt.
 */
export function confirmAction(message: string): boolean {
  if (isReadOnlyDashboard()) {
    notifyReadOnly();
    return false;
  }
  return window.confirm(message);
}
