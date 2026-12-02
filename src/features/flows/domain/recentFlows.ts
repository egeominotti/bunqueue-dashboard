import { MAX_FLOW_NODES } from './flowConstants';
import { flowJobIdError } from './flowSnapshot';

const RECENT_KEY = 'bq-dash-recent-flows';
const RECENT_MAX = 8;

export interface RecentFlow {
  root: string;
  nodes: number;
  at: number;
}

export function recentFlowsStorageKey(target: string): string {
  return `${RECENT_KEY}:${encodeURIComponent(target.trim() || '/api')}`;
}

export function readRecentFlows(target: string, persist: boolean): RecentFlow[] {
  if (!persist) return [];
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(recentFlowsStorageKey(target)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const valid: RecentFlow[] = [];
    for (const item of raw) {
      const candidate = item as RecentFlow | null | undefined;
      if (
        typeof candidate?.root !== 'string' ||
        flowJobIdError(candidate.root) !== null ||
        seen.has(candidate.root) ||
        !Number.isSafeInteger(candidate.nodes) ||
        candidate.nodes <= 1 ||
        candidate.nodes > MAX_FLOW_NODES ||
        !Number.isFinite(candidate.at) ||
        candidate.at < 0
      ) {
        continue;
      }
      seen.add(candidate.root);
      valid.push(candidate);
      if (valid.length >= RECENT_MAX) break;
    }
    return valid;
  } catch {
    return [];
  }
}

export function pushRecentFlow(
  target: string,
  list: RecentFlow[],
  entry: RecentFlow,
  persist: boolean
): RecentFlow[] {
  const next = [entry, ...list.filter((item) => item.root !== entry.root)].slice(0, RECENT_MAX);
  if (!persist) return next;
  try {
    localStorage.setItem(recentFlowsStorageKey(target), JSON.stringify(next));
  } catch {
    // The in-memory list remains available when storage is blocked or full.
  }
  return next;
}
