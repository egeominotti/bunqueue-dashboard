import { create } from 'zustand';

export type ConnectionState = 'connecting' | 'connected' | 'degraded' | 'offline';

export const CONNECTION_STATE_META: Record<ConnectionState, { dot: string; label: string }> = {
  connecting: { dot: 'bg-faint', label: 'connecting' },
  connected: { dot: 'bg-success', label: 'connected' },
  degraded: { dot: 'bg-warning', label: 'reachable, degraded' },
  offline: { dot: 'bg-danger', label: 'offline' },
};

/** Reduce one health poll to the indicator state. */
export function connectionStateFrom(poll: {
  loading: boolean;
  error: unknown;
  data: { healthy: boolean } | null | undefined;
}): ConnectionState {
  if (poll.loading) return 'connecting';
  if (poll.error || !poll.data) return 'offline';
  return poll.data.healthy ? 'connected' : 'degraded';
}

interface ConnectionHealthState {
  state: ConnectionState;
  report: (state: ConnectionState) => void;
}

/**
 * Health of the active broker, as last polled by the sidebar's ConnectionBadge
 * (always mounted, also while the mobile drawer is closed). Other indicators,
 * such as the mobile top bar pill, read it here instead of polling again.
 */
export const useConnectionHealthStore = create<ConnectionHealthState>((set) => ({
  state: 'connecting',
  report: (state) => set((prev) => (prev.state === state ? prev : { state })),
}));
