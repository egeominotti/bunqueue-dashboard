import { memo } from 'react';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { serverInfoApi } from '@/lib/bq/serverApi';
import { cn } from '@/lib/cn';
import { usePolledData } from '@/lib/usePolledData';

type ConnectionState = 'connecting' | 'connected' | 'degraded' | 'offline';

const STATE_META: Record<ConnectionState, { dot: string; label: string }> = {
  connecting: { dot: 'bg-faint', label: 'connecting' },
  connected: { dot: 'bg-success', label: 'connected' },
  degraded: { dot: 'bg-warning', label: 'reachable, degraded' },
  offline: { dot: 'bg-danger', label: 'offline' },
};

/** Passive, honest health indicator and node selector pinned at the bottom of the rail. */
export const ConnectionBadge = memo(function ConnectionBadge() {
  const baseUrl = useConnectionStore((s) => s.baseUrl);
  const profiles = useConnectionStore((s) => s.profiles);
  const activeProfileId = useConnectionStore((s) => s.activeProfileId);
  const activateProfile = useConnectionStore((s) => s.activateProfile);
  const { data, error, loading } = usePolledData(
    async (signal) => {
      const health = await serverInfoApi.health(signal);
      if (!health || typeof health.ok !== 'boolean') throw new Error('Malformed health response');
      return { healthy: health.ok };
    },
    [],
    { intervalMs: 15000 }
  );
  const state: ConnectionState = loading
    ? 'connecting'
    : error || !data
      ? 'offline'
      : data.healthy
        ? 'connected'
        : 'degraded';
  const meta = STATE_META[state];
  const host = baseUrl.replace(/^https?:\/\//, '') || 'local';

  return (
    <div className="flex items-center gap-2 border-t border-line bg-surface/60 px-3 py-2">
      <span className={cn('size-2 shrink-0 rounded-full', meta.dot)} title={meta.label} />
      <label className="sr-only" htmlFor="active-bunqueue-node">
        Active Bunqueue node
      </label>
      <select
        id="active-bunqueue-node"
        aria-label="Active Bunqueue node"
        value={activeProfileId}
        onChange={(event) => activateProfile(event.target.value)}
        title={`${profiles.length} configured node${profiles.length === 1 ? '' : 's'} · ${baseUrl}`}
        className="min-w-0 flex-1 truncate rounded-sm bg-transparent text-[0.786rem] font-medium text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {profiles.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name}
          </option>
        ))}
      </select>
      <span className="sr-only" title={baseUrl}>
        {host}
      </span>
      <span
        className="shrink-0 text-[0.714rem] font-semibold text-cyan tnum"
        aria-label={`${profiles.length} nodes`}
      >
        {profiles.length}×
      </span>
      <span className="sr-only">{meta.label}</span>
    </div>
  );
});
