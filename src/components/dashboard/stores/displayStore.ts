import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type DisplayTimeZone, isDisplayTimeZone, setDisplayTimeZone } from '@/lib/displayTimeZone';
import { createResilientStateStorage } from './resilientStateStorage';

const DISPLAY_STORAGE_KEY = 'bq-dash-display';
const DISPLAY_STORAGE_VERSION = 1;

interface DisplayState {
  timeZone: DisplayTimeZone;
  setTimeZone: (timeZone: DisplayTimeZone) => void;
}

function sanitizeDisplayState(value: unknown): { timeZone: DisplayTimeZone } {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as { timeZone?: unknown }).timeZone
      : undefined;
  return { timeZone: isDisplayTimeZone(raw) ? raw : 'local' };
}

/** Display preferences that are safe to persist (no secrets, no server state). */
export const useDisplayStore = create<DisplayState>()(
  persist(
    (set) => ({
      timeZone: 'local',
      setTimeZone: (timeZone) => {
        const next = isDisplayTimeZone(timeZone) ? timeZone : 'local';
        setDisplayTimeZone(next);
        set({ timeZone: next });
      },
    }),
    {
      name: DISPLAY_STORAGE_KEY,
      version: DISPLAY_STORAGE_VERSION,
      storage: createJSONStorage(() =>
        createResilientStateStorage({
          key: DISPLAY_STORAGE_KEY,
          version: DISPLAY_STORAGE_VERSION,
          sanitizeState: sanitizeDisplayState,
        })
      ),
      partialize: (state) => ({ timeZone: state.timeZone }),
      merge: (persisted, current) => ({ ...current, ...sanitizeDisplayState(persisted) }),
      onRehydrateStorage: () => (state) => {
        if (state) setDisplayTimeZone(state.timeZone);
      },
    }
  )
);
