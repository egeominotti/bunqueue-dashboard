import { create } from 'zustand';
import { markReadOnlyFromServer } from '@/lib/governance';
import { resolveRouterBasename, runtimeConfigValue } from '@/lib/runtimeConfig';
import { CONNECTION_DEFAULTS } from './connectionPersistence';
import { type ConnectionProfile, MAX_CONNECTION_PROFILES } from './connectionProfiles';
import { useConnectionStore } from './connectionStore';
import { normalizeBaseUrl } from './connectionTarget';

/**
 * What the dashboard server announces at `<base>/-/config`: brokers it proxies
 * at `<base>/brokers/<id>` (shown as server-managed fleet nodes) and whether
 * the browser may still reach other brokers directly. Static hosting and the
 * Vite dev server have no such endpoint: then nothing changes.
 */
export interface ServerBroker {
  id: string;
  baseUrl: string;
}

export interface ServerConnectionConfig {
  readOnly: boolean;
  directBrokers: boolean;
  brokers: ServerBroker[];
}

interface ServerConnectionPolicyState {
  /** False when the server's CSP only allows connections to itself. */
  directBrokers: boolean;
}

export const useServerConnectionPolicy = create<ServerConnectionPolicyState>(() => ({
  directBrokers: true,
}));

export const DIRECT_BROKER_ERROR =
  'This dashboard only connects through its own server. Pick a server-managed broker, or ask an administrator to add this one to DASHBOARD_BROKERS.';

const BROKER_ID = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

export function managedProfileId(brokerId: string): string {
  return `broker-${brokerId}`;
}

/** Validates the server's answer; anything unexpected means "no server config". */
export function parseServerConnectionConfig(value: unknown): ServerConnectionConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.ok !== true || !Array.isArray(raw.brokers)) return null;
  const brokers: ServerBroker[] = [];
  for (const candidate of raw.brokers.slice(0, MAX_CONNECTION_PROFILES)) {
    const entry = (candidate ?? {}) as Record<string, unknown>;
    const id = typeof entry.id === 'string' && BROKER_ID.test(entry.id) ? entry.id : null;
    const baseUrl = normalizeBaseUrl(entry.baseUrl);
    // Server-managed brokers are always same-origin paths, never another host.
    if (!id || !baseUrl?.startsWith('/') || brokers.some((broker) => broker.id === id)) continue;
    brokers.push({ id, baseUrl });
  }
  return { readOnly: raw.readOnly === true, directBrokers: raw.directBrokers !== false, brokers };
}

/** True when a profile target goes to this dashboard's own origin. */
export function isSameOriginTarget(
  target: string,
  origin = typeof window === 'undefined' ? '' : window.location.origin
): boolean {
  if (target.startsWith('/')) return true;
  try {
    return new URL(target).origin === origin;
  } catch {
    return false;
  }
}

/** Error for a target the server's connection policy (and CSP) will block, if any. */
export function directTargetError(target: string): string | null {
  if (useServerConnectionPolicy.getState().directBrokers) return null;
  return isSameOriginTarget(target) ? null : DIRECT_BROKER_ERROR;
}

/** Replace the server-managed profiles with the server's current list. */
export function applyServerConnectionConfig(config: ServerConnectionConfig): void {
  useServerConnectionPolicy.setState({ directBrokers: config.directBrokers });
  const state = useConnectionStore.getState();
  const managedIds = new Set(config.brokers.map((broker) => managedProfileId(broker.id)));
  const managed: ConnectionProfile[] = config.brokers.map((broker) => {
    const id = managedProfileId(broker.id);
    const existing = state.profiles.find((profile) => profile.id === id && profile.managed);
    return {
      id,
      name: existing?.name ?? broker.id,
      baseUrl: broker.baseUrl,
      agentBaseUrl: CONNECTION_DEFAULTS.agentBaseUrl,
      managed: true,
    };
  });
  const own = state.profiles.filter((profile) => !profile.managed && !managedIds.has(profile.id));
  const profiles = [...own.slice(0, MAX_CONNECTION_PROFILES - managed.length), ...managed];
  if (!profiles.length) return;
  const active = profiles.find((profile) => profile.id === state.activeProfileId);
  const changed =
    profiles.length !== state.profiles.length ||
    profiles.some((profile, index) => {
      const previous = state.profiles[index];
      return (
        !previous ||
        previous.id !== profile.id ||
        previous.name !== profile.name ||
        previous.baseUrl !== profile.baseUrl ||
        previous.agentBaseUrl !== profile.agentBaseUrl ||
        Boolean(previous.managed) !== Boolean(profile.managed)
      );
    });
  if (changed) {
    useConnectionStore.setState(
      active
        ? { profiles, baseUrl: active.baseUrl, agentBaseUrl: active.agentBaseUrl }
        : {
            profiles,
            activeProfileId: profiles[0].id,
            baseUrl: profiles[0].baseUrl,
            agentBaseUrl: profiles[0].agentBaseUrl,
            token: '',
            agentToken: '',
          }
    );
  }
  if (config.readOnly) {
    for (const base of new Set([
      CONNECTION_DEFAULTS.baseUrl,
      ...config.brokers.map((b) => b.baseUrl),
    ])) {
      markReadOnlyFromServer(base);
    }
  }
}

export function serverConfigUrl(): string {
  const base = resolveRouterBasename(
    runtimeConfigValue('__BUNQUEUE_BASE_PATH__'),
    import.meta.env.BASE_URL
  );
  return `${base === '/' ? '' : base}/-/config`;
}

/** Fetch `/-/config` once at startup; failures leave the dashboard as it was. */
export async function loadServerConnectionConfig(
  fetchImpl: typeof fetch = fetch,
  url = serverConfigUrl()
): Promise<ServerConnectionConfig | null> {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.includes('application/json')) return null;
    const config = parseServerConnectionConfig(await response.json());
    if (config) applyServerConnectionConfig(config);
    return config;
  } catch {
    return null;
  }
}
