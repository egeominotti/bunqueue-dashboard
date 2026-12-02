import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type BackupSchedule = 'disabled' | '6h' | '12h' | '24h';
export type S3AddressingStyle = 'auto' | 'virtual-hosted' | 'path-style';

/**
 * S3 backup settings are stored client-side. bunqueue OSS configures S3 backup
 * via server environment variables (S3_BACKUP_ENABLED, S3_BUCKET, …), so this is
 * a helper to assemble that config — it is not pushed to the server at runtime.
 */
interface S3State {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  schedule: BackupSchedule;
  pathPrefix: string;
  virtualHostedStyle: S3AddressingStyle;
  retention: number;
  set: (patch: Partial<Omit<S3State, 'set'>>) => void;
}

export const S3_STORAGE_KEY = 'bq-dash-s3';
const S3_STORAGE_VERSION = 2;
const SCHEDULES: readonly BackupSchedule[] = ['disabled', '6h', '12h', '24h'];

const S3_DEFAULTS = {
  endpoint: '',
  region: 'us-east-1',
  bucket: '',
  schedule: 'disabled' as BackupSchedule,
  pathPrefix: '',
  virtualHostedStyle: 'auto' as S3AddressingStyle,
  retention: 7,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeString(value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' && value.length <= max ? value : fallback;
}

function safeSchedule(value: unknown): BackupSchedule {
  return SCHEDULES.includes(value as BackupSchedule) ? (value as BackupSchedule) : 'disabled';
}

function safeAddressingStyle(value: unknown): S3AddressingStyle {
  return value === 'virtual-hosted' || value === 'path-style' ? value : 'auto';
}

/** Retention Bunqueue accepts; the page validates raw drafts against the same rule. */
export function isValidS3Retention(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000
  );
}

function safeRetention(value: unknown): number {
  return isValidS3Retention(value) ? value : S3_DEFAULTS.retention;
}

export type PersistedS3State = typeof S3_DEFAULTS;

/** Sanitize stale/user-controlled storage before UI string operations consume it. */
export function sanitizedPersistedS3State(value: unknown): PersistedS3State {
  const stored = isRecord(value) ? value : {};
  return {
    endpoint: safeString(stored.endpoint, S3_DEFAULTS.endpoint, 2_048),
    region: safeString(stored.region, S3_DEFAULTS.region, 128),
    bucket: safeString(stored.bucket, S3_DEFAULTS.bucket, 255),
    schedule: safeSchedule(stored.schedule),
    pathPrefix: safeString(stored.pathPrefix, S3_DEFAULTS.pathPrefix, 1_024),
    virtualHostedStyle: safeAddressingStyle(stored.virtualHostedStyle),
    retention: safeRetention(stored.retention),
  };
}

/**
 * The subset of state persisted to localStorage. Credentials
 * (accessKeyId/secretAccessKey) are deliberately EXCLUDED — an AWS secret in
 * plaintext-at-rest is readable by any same-origin XSS or browser extension and
 * never expires. Keys stay in memory for the session only.
 */
export function persistedS3State(
  s: S3State
): Omit<S3State, 'accessKeyId' | 'secretAccessKey' | 'sessionToken' | 'set'> {
  return sanitizedPersistedS3State(s);
}

function browserStorage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeStoredEnvelope(raw: string): { hydration: string; canonical: string } | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const envelope = isRecord(parsed) ? parsed : {};
    const rawState = 'state' in envelope ? envelope.state : envelope;
    const state = sanitizedPersistedS3State(rawState);
    const version = typeof envelope.version === 'number' ? envelope.version : undefined;
    return {
      hydration: JSON.stringify({ state, ...(version === undefined ? {} : { version }) }),
      canonical: JSON.stringify({ state, version: S3_STORAGE_VERSION }),
    };
  } catch {
    return null;
  }
}

let lastS3Storage: Storage | null = null;
let lastS3Written: string | null = null;

const resilientS3Storage: StateStorage = {
  getItem(name) {
    const storage = browserStorage();
    if (!storage) return null;
    let raw: string | null;
    try {
      raw = storage.getItem(name);
    } catch {
      return null;
    }
    if (raw === null || name !== S3_STORAGE_KEY) {
      if (name === S3_STORAGE_KEY) {
        lastS3Storage = storage;
        lastS3Written = null;
      }
      return raw;
    }
    const sanitized = sanitizeStoredEnvelope(raw);
    if (!sanitized) {
      lastS3Storage = storage;
      lastS3Written = null;
      try {
        storage.removeItem(name);
      } catch {
        // Invalid optional storage falls back to safe defaults.
      }
      return null;
    }
    if (raw !== sanitized.canonical) {
      try {
        storage.setItem(name, sanitized.canonical);
        lastS3Storage = storage;
        lastS3Written = sanitized.canonical;
      } catch {
        lastS3Storage = storage;
        lastS3Written = null;
        // Never retain a legacy credential-bearing blob just because its
        // canonical replacement could not be written.
        try {
          storage.removeItem(name);
        } catch {
          // Sanitized in-memory hydration remains safe either way.
        }
      }
    } else {
      lastS3Storage = storage;
      lastS3Written = sanitized.canonical;
    }
    return sanitized.hydration;
  },
  setItem(name, value) {
    const storage = browserStorage();
    if (!storage) return;
    if (name === S3_STORAGE_KEY && storage === lastS3Storage && value === lastS3Written) return;
    try {
      storage.setItem(name, value);
      if (name === S3_STORAGE_KEY) {
        lastS3Storage = storage;
        lastS3Written = value;
      }
    } catch {
      if (name === S3_STORAGE_KEY) lastS3Written = null;
      // Storage is best-effort; keep the already-applied in-memory draft.
    }
  },
  removeItem(name) {
    if (name === S3_STORAGE_KEY) lastS3Written = null;
    try {
      browserStorage()?.removeItem(name);
    } catch {
      // Durable cleanup is best-effort.
    }
  },
};

function safePatchString(next: unknown, current: string, fallback: string, max: number): string {
  return safeString(next, safeString(current, fallback, max), max);
}

export const useS3Store = create<S3State>()(
  persist(
    (set) => ({
      ...S3_DEFAULTS,
      accessKeyId: '',
      secretAccessKey: '',
      sessionToken: '',
      set: (patch) =>
        set((current) => {
          const next = { ...current, ...patch };
          return {
            endpoint: safePatchString(next.endpoint, current.endpoint, S3_DEFAULTS.endpoint, 2_048),
            region: safePatchString(next.region, current.region, S3_DEFAULTS.region, 128),
            bucket: safePatchString(next.bucket, current.bucket, S3_DEFAULTS.bucket, 255),
            schedule: SCHEDULES.includes(next.schedule)
              ? next.schedule
              : safeSchedule(current.schedule),
            pathPrefix: safePatchString(
              next.pathPrefix,
              current.pathPrefix,
              S3_DEFAULTS.pathPrefix,
              1_024
            ),
            virtualHostedStyle:
              next.virtualHostedStyle === 'auto' ||
              next.virtualHostedStyle === 'virtual-hosted' ||
              next.virtualHostedStyle === 'path-style'
                ? next.virtualHostedStyle
                : safeAddressingStyle(current.virtualHostedStyle),
            retention: isValidS3Retention(next.retention)
              ? next.retention
              : safeRetention(current.retention),
            accessKeyId: safePatchString(next.accessKeyId, current.accessKeyId, '', 512),
            secretAccessKey: safePatchString(
              next.secretAccessKey,
              current.secretAccessKey,
              '',
              2_048
            ),
            sessionToken: safePatchString(next.sessionToken, current.sessionToken, '', 4_096),
          };
        }),
    }),
    {
      name: S3_STORAGE_KEY,
      version: S3_STORAGE_VERSION,
      storage: createJSONStorage(() => resilientS3Storage),
      partialize: persistedS3State,
      migrate: sanitizedPersistedS3State,
      merge: (persisted, current) => ({
        ...current,
        ...sanitizedPersistedS3State(persisted),
        accessKeyId: '',
        secretAccessKey: '',
        sessionToken: '',
      }),
    }
  )
);
