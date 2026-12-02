import { memo, Suspense, useEffect } from 'react';
import { useAlertRuntimeStore } from '@/components/dashboard/stores/alertRuntimeStore';
import { useAlertsStore } from '@/components/dashboard/stores/alertsStore';
import { retryableLazy } from '@/lib/retryableLazy';

const AlertEngineRunner = /* @__PURE__ */ retryableLazy(() =>
  import('./AlertEngineRunner').then((m) => ({ default: m.AlertEngineRunner }))
);

/**
 * Headless alert engine gate mounted once in AppLayout. Keeps the full alert
 * polling engine out of the initial bundle and completely idle when no alert
 * rules are enabled.
 */
export const AlertEngine = memo(function AlertEngine() {
  const hasEnabledRules = useAlertsStore((s) => s.rules.some((rule) => rule.enabled));

  useEffect(() => {
    if (hasEnabledRules) return;
    const prev = useAlertRuntimeStore.getState();
    if (prev.breaching.length > 0 || prev.status !== 'idle' || prev.error !== null) {
      useAlertRuntimeStore.setState({ breaching: [], status: 'idle', error: null });
    }
  }, [hasEnabledRules]);

  if (!hasEnabledRules) return null;
  return (
    <Suspense fallback={null}>
      <AlertEngineRunner />
    </Suspense>
  );
});
