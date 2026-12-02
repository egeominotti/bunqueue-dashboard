import { useAlertEngine } from '@/lib/useAlertEngine';

/** Lazily loaded only when at least one alert rule is enabled. */
export function AlertEngineRunner() {
  useAlertEngine();
  return null;
}
