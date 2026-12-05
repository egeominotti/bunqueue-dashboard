import { memo, useMemo, useState } from 'react';
import { type AlertRule, METRIC_LABELS } from '@/components/dashboard/stores/alertsStore';
import { IconButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/feedback';
import { Toggle } from '@/components/ui/form';
import { IconTrash } from '@/components/ui/icons';
import { Pagination } from '@/components/ui/Pagination';

const RULES_PAGE_SIZE = 25;

const AlertRuleRow = memo(function AlertRuleRow({
  rule,
  onToggle,
  onDelete,
}: {
  rule: AlertRule;
  onToggle: (id: string) => void;
  onDelete: (rule: AlertRule) => void;
}) {
  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-5 py-3 font-medium text-fg">{rule.name}</td>
      <td className="px-5 py-3 text-muted">
        {METRIC_LABELS[rule.metric]} {rule.operator}{' '}
        <span className="font-semibold text-accent">{rule.threshold}</span>
      </td>
      <td className="px-5 py-3 text-muted">{rule.queue || 'All queues'}</td>
      <td className="px-5 py-3">
        <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-muted">Browser</span>
      </td>
      <td className="px-5 py-3">
        <Toggle
          checked={rule.enabled}
          onChange={() => onToggle(rule.id)}
          label={`Enable rule ${rule.name}`}
        />
      </td>
      <td className="px-5 py-3 text-right">
        <IconButton aria-label={`Delete rule ${rule.name}`} onClick={() => onDelete(rule)}>
          <IconTrash className="size-3.5" />
        </IconButton>
      </td>
    </tr>
  );
});

export const AlertRulesTable = memo(function AlertRulesTable({
  rules,
  onToggle,
  onDelete,
}: {
  rules: readonly AlertRule[];
  onToggle: (id: string) => void;
  onDelete: (rule: AlertRule) => void;
}) {
  const [page, setPage] = useState(0);
  const safePage = Math.min(page, Math.max(0, Math.ceil(rules.length / RULES_PAGE_SIZE) - 1));
  const rows = useMemo(
    () => rules.slice(safePage * RULES_PAGE_SIZE, (safePage + 1) * RULES_PAGE_SIZE),
    [rules, safePage]
  );

  if (rules.length === 0) {
    return (
      <EmptyState
        title="No alert rules"
        hint="Create a rule to be notified when a threshold is crossed."
      />
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[0.786rem] uppercase tracking-wider text-faint">
              <th className="px-5 py-3 font-medium">Rule</th>
              <th className="px-5 py-3 font-medium">Condition</th>
              <th className="px-5 py-3 font-medium">Queue</th>
              <th className="px-5 py-3 font-medium">Delivery</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="w-12 px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((rule) => (
              <AlertRuleRow key={rule.id} rule={rule} onToggle={onToggle} onDelete={onDelete} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={safePage}
        pageSize={RULES_PAGE_SIZE}
        total={rules.length}
        onPageChange={setPage}
        label="rules"
      />
    </>
  );
});
