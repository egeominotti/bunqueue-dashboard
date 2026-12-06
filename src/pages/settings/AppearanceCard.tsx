import { useConnectionStore } from '@/components/dashboard/stores/connectionStore';
import { useDisplayStore } from '@/components/dashboard/stores/displayStore';
import { isTheme, THEMES, useThemeStore } from '@/components/dashboard/stores/themeStore';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Select } from '@/components/ui/form';
import { isDisplayTimeZone, localTimeZoneName } from '@/lib/displayTimeZone';

const REFRESH_OPTIONS = [
  ['1000', '1 second'],
  ['2000', '2 seconds'],
  ['3000', '3 seconds'],
  ['5000', '5 seconds'],
  ['10000', '10 seconds'],
] as const;

function formatCustomRefresh(ms: number): string {
  if (ms % 1000 === 0) {
    const seconds = ms / 1000;
    return `${seconds} ${seconds === 1 ? 'second' : 'seconds'} (custom)`;
  }
  return `${ms} ms (custom)`;
}

export function AppearanceCard() {
  const refreshMs = useConnectionStore((s) => s.refreshMs);
  const setRefreshMs = useConnectionStore((s) => s.setRefreshMs);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const timeZone = useDisplayStore((s) => s.timeZone);
  const setTimeZone = useDisplayStore((s) => s.setTimeZone);
  const hasPreset = REFRESH_OPTIONS.some(([value]) => Number(value) === refreshMs);
  const customRefresh =
    !hasPreset && Number.isFinite(refreshMs) && refreshMs > 0 ? String(refreshMs) : null;
  return (
    <Card>
      <CardHeader title="Appearance & refresh" />
      <div className="grid grid-cols-2 gap-4">
        <Field label="Theme">
          <Select
            name="theme"
            autoComplete="off"
            value={theme}
            onChange={(event) => {
              if (isTheme(event.target.value)) setTheme(event.target.value);
            }}
          >
            {THEMES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}: {option.description}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Time zone">
          <Select
            name="time-zone"
            autoComplete="off"
            value={timeZone}
            onChange={(event) => {
              if (isDisplayTimeZone(event.target.value)) setTimeZone(event.target.value);
            }}
          >
            <option value="local">Local ({localTimeZoneName()})</option>
            <option value="utc">UTC</option>
          </Select>
        </Field>
        <Field label="Refresh interval">
          <Select
            name="refresh-interval"
            autoComplete="off"
            value={String(refreshMs)}
            onChange={(event) => setRefreshMs(Number(event.target.value))}
          >
            {REFRESH_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {customRefresh && (
              <option value={customRefresh}>{formatCustomRefresh(refreshMs)}</option>
            )}
          </Select>
        </Field>
      </div>
    </Card>
  );
}
