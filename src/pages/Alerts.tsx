import { useCallback, useState } from 'react';
import { type AlertRule, useAlertsStore } from '@/components/dashboard/stores/alertsStore';
import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, OfflineBanner } from '@/components/ui/feedback';
import { IconCheck } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { formatRelativeTime } from '@/lib/format';
import {
  alertConnectionIdentity,
  enableNotifications,
  useAlertRuntimeStore,
} from '@/lib/useAlertEngine';
import { AlertRulesTable } from './alerts/AlertRulesTable';
import { RuleForm } from './alerts/RuleForm';

export type { AlertRuleDraft } from './alerts/model';
export { buildAlertRule, channelTargetError } from './alerts/model';
export { RuleForm } from './alerts/RuleForm';

const BREACH_PAGE_SIZE = 25;

function initialPermission(): NotificationPermission | 'unsupported' {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export function Alerts() {
  const rules = useAlertsStore((s) => s.rules);
  const addRule = useAlertsStore((s) => s.addRule);
  const removeRule = useAlertsStore((s) => s.removeRule);
  const toggleRule = useAlertsStore((s) => s.toggleRule);
  const runtimeBreaches = useAlertRuntimeStore((s) => s.breaching);
  const runtimeStatus = useAlertRuntimeStore((s) => s.status);
  const runtimeError = useAlertRuntimeStore((s) => s.error);
  const runtimeIdentity = useAlertRuntimeStore((s) => s.connectionIdentity);
  const connectionIdentity = useConnectionStore((s) => alertConnectionIdentity(s.baseUrl, s.token));
  const hasEnabledRules = rules.some((rule) => rule.enabled);
  // The headless engine resets in an effect. Gate its store snapshot during the
  // render that changes connection so server A's breaches never paint under B.
  const runtimeIsCurrent = runtimeIdentity === connectionIdentity;
  const breaching = runtimeIsCurrent ? runtimeBreaches : [];
  const [breachPage, setBreachPage] = useState(0);
  const breachStart = breachPage * BREACH_PAGE_SIZE;
  const status = runtimeIsCurrent ? runtimeStatus : hasEnabledRules ? 'checking' : 'idle';
  const statusError = runtimeIsCurrent ? runtimeError : null;
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    initialPermission
  );

  const requestPermission = async () => {
    setPermission(await enableNotifications());
  };

  const handleDeleteRule = useCallback(
    (rule: AlertRule) => {
      if (window.confirm(`Delete alert rule "${rule.name}"?`)) removeRule(rule.id);
    },
    [removeRule]
  );

  return (
    <div>
      <PageHeader
        title="Alerts"
        description="Threshold rules evaluated live in your browser."
        live={hasEnabledRules && status === 'live'}
        actions={
          <>
            {permission === 'granted' ? (
              <span className="flex items-center gap-1.5 text-sm text-success">
                <IconCheck className="size-4" /> Desktop alerts on
              </span>
            ) : permission === 'unsupported' ? (
              <span className="text-sm text-faint">Notifications unsupported</span>
            ) : permission === 'denied' ? (
              <span className="text-sm text-faint">
                Desktop alerts blocked — allow notifications in browser settings
              </span>
            ) : (
              <Button size="sm" onClick={requestPermission}>
                Enable desktop notifications
              </Button>
            )}
            <Button
              variant="accent"
              size="sm"
              aria-expanded={showRuleForm}
              aria-controls="alert-rule-form"
              onClick={() => setShowRuleForm((v) => !v)}
            >
              + Create Alert Rule
            </Button>
          </>
        }
      />

      {hasEnabledRules && status === 'checking' && (
        <p role="status" className="mb-4 text-sm text-muted">
          Checking alert metrics for the connected server…
        </p>
      )}
      {hasEnabledRules && status === 'degraded' && (
        <OfflineBanner
          message={
            statusError ?? 'Alert metrics are unavailable; current rule results may be stale.'
          }
        />
      )}

      <div className="mb-6 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm text-warning">
        Rules are evaluated in this browser while a tab is open (even backgrounded), raising an
        in-app toast and — if enabled — a desktop notification. bunqueue OSS has no alerting
        backend, so email/webhook/slack delivery still needs your own monitoring or hosted bunqueue
        Cloud.
      </div>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-fg">Triggered Alerts</h2>
        {breaching.length === 0 ? (
          <EmptyState
            icon={<IconCheck />}
            title="No triggered alerts"
            hint={
              !hasEnabledRules
                ? 'No enabled rules yet. Create one below.'
                : status === 'live'
                  ? 'All enabled rules are within their thresholds.'
                  : status === 'checking'
                    ? 'Alert metrics are still being checked.'
                    : 'Alert metrics are unavailable; no all-clear result is available.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-danger/30 bg-red-500/5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
                    <th className="px-5 py-3 font-medium">Rule</th>
                    <th className="px-5 py-3 font-medium">Condition</th>
                    <th className="px-5 py-3 font-medium">Queue</th>
                    <th className="px-5 py-3 text-right font-medium">Current</th>
                    <th className="px-5 py-3 text-right font-medium">Since</th>
                  </tr>
                </thead>
                <tbody>
                  {breaching.slice(breachStart, breachStart + BREACH_PAGE_SIZE).map((b) => (
                    <tr key={b.ruleId} className="border-b border-line last:border-0">
                      <td className="px-5 py-3 font-medium text-danger">{b.ruleName}</td>
                      <td className="px-5 py-3 text-muted">
                        {b.metricLabel} {b.operator}{' '}
                        <span className="font-semibold text-fg">{b.threshold}</span>
                      </td>
                      <td className="px-5 py-3 text-muted">{b.queue || 'All queues'}</td>
                      <td className="px-5 py-3 text-right tnum font-semibold text-danger">
                        {Math.round(b.value * 100) / 100}
                      </td>
                      <td className="px-5 py-3 text-right text-faint">
                        {formatRelativeTime(b.at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={breachPage}
              pageSize={BREACH_PAGE_SIZE}
              total={breaching.length}
              onPageChange={setBreachPage}
              label="triggered alerts"
            />
          </>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-fg">Alert Rules</h2>
        {showRuleForm && (
          <div id="alert-rule-form">
            <Card className="mb-4">
              <RuleForm
                onAdd={(r) => {
                  const result = addRule(r);
                  if (result.ok) setShowRuleForm(false);
                  return result;
                }}
              />
            </Card>
          </div>
        )}
        <AlertRulesTable rules={rules} onToggle={toggleRule} onDelete={handleDeleteRule} />
      </section>
    </div>
  );
}
