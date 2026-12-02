import { create } from 'zustand';
import type { Breach } from '@/lib/alertEngineMetrics';

export interface AlertRuntime {
  breaching: Breach[];
  status: 'idle' | 'checking' | 'live' | 'degraded';
  error: string | null;
  connectionIdentity: string | null;
  setBreaching: (breaches: Breach[]) => void;
}

/**
 * Lightweight runtime store kept separate from `useAlertEngine.ts` so Sidebar
 * and initial shell renders do not pull the full alert evaluation engine into
 * the initial entry bundle when no alert rules are enabled.
 */
export const useAlertRuntimeStore = create<AlertRuntime>((set) => ({
  breaching: [],
  status: 'idle',
  error: null,
  connectionIdentity: null,
  setBreaching: (breaching) => set({ breaching }),
}));
