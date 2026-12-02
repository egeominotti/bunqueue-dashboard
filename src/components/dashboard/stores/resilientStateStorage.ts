import type { StateStorage } from 'zustand/middleware';

interface ResilientStorageOptions {
  key: string;
  version: number;
  /**
   * Receives the envelope's stored version so version-gated migrations can run
   * before the canonical rewrite stamps the current version over it.
   */
  sanitizeState: (value: unknown, storedVersion?: number) => unknown;
  onError?: (error: unknown) => void;
  reportMissingWrites?: boolean;
  /** Skip synchronous localStorage writes when the serialized value is unchanged. */
  deduplicateWrites?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function browserStorage(options: ResilientStorageOptions, writing = false): Storage | null {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage ?? null;
    if (!storage && writing && options.reportMissingWrites) {
      options.onError?.(new Error('localStorage is unavailable'));
    }
    return storage;
  } catch (error) {
    options.onError?.(error);
    return null;
  }
}

function sanitizedEnvelope(raw: string, options: ResilientStorageOptions) {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const envelope = isRecord(parsed) ? parsed : {};
    const storedVersion = typeof envelope.version === 'number' ? envelope.version : undefined;
    const state = options.sanitizeState(
      'state' in envelope ? envelope.state : envelope,
      storedVersion
    );
    return {
      hydration: JSON.stringify({
        state,
        ...(storedVersion === undefined ? {} : { version: storedVersion }),
      }),
      canonical: JSON.stringify({ state, version: options.version }),
    };
  } catch (error) {
    options.onError?.(error);
    return null;
  }
}

/** Optional localStorage durability that never lets browser policy break in-memory state. */
export function createResilientStateStorage(options: ResilientStorageOptions): StateStorage {
  const report = (error: unknown) => options.onError?.(error);
  let lastStorage: Storage | null = null;
  let lastWritten: string | null = null;
  return {
    getItem(name) {
      const storage = browserStorage(options);
      if (!storage) return null;
      let raw: string | null;
      try {
        raw = storage.getItem(name);
      } catch (error) {
        report(error);
        return null;
      }
      if (raw === null || name !== options.key) {
        if (name === options.key) {
          lastStorage = storage;
          lastWritten = null;
        }
        return raw;
      }
      const sanitized = sanitizedEnvelope(raw, options);
      if (!sanitized) {
        lastStorage = storage;
        lastWritten = null;
        try {
          storage.removeItem(name);
        } catch (error) {
          report(error);
        }
        return null;
      }
      if (raw !== sanitized.canonical) {
        try {
          storage.setItem(name, sanitized.canonical);
          lastStorage = storage;
          lastWritten = sanitized.canonical;
        } catch (error) {
          lastStorage = storage;
          lastWritten = null;
          report(error);
          // Historical envelopes may contain secrets. Delete rather than retain
          // them when browser policy prevents a canonical rewrite.
          try {
            storage.removeItem(name);
          } catch (removeError) {
            report(removeError);
          }
        }
      } else {
        lastStorage = storage;
        lastWritten = sanitized.canonical;
      }
      return sanitized.hydration;
    },
    setItem(name, value) {
      const storage = browserStorage(options, true);
      if (!storage) return;
      if (
        options.deduplicateWrites &&
        name === options.key &&
        storage === lastStorage &&
        value === lastWritten
      ) {
        return;
      }
      try {
        storage.setItem(name, value);
        if (name === options.key) {
          lastStorage = storage;
          lastWritten = value;
        }
      } catch (error) {
        if (name === options.key) lastWritten = null;
        report(error);
      }
    },
    removeItem(name) {
      if (name === options.key) lastWritten = null;
      const storage = browserStorage(options);
      if (!storage) return;
      try {
        storage.removeItem(name);
      } catch (error) {
        report(error);
      }
    },
  };
}
