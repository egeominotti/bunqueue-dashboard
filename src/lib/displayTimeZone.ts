/**
 * Which clock every timestamp in the dashboard uses. Formatters read it at call
 * time; `displayStore` keeps it in sync with the persisted preference.
 */
export type DisplayTimeZone = 'local' | 'utc';

let current: DisplayTimeZone = 'local';

export function getDisplayTimeZone(): DisplayTimeZone {
  return current;
}

export function setDisplayTimeZone(zone: DisplayTimeZone): void {
  current = zone === 'utc' ? 'utc' : 'local';
}

export function isDisplayTimeZone(value: unknown): value is DisplayTimeZone {
  return value === 'local' || value === 'utc';
}

/** IANA name of the browser's zone, such as `Europe/Rome` (falls back to `Local`). */
export function localTimeZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    return 'Local';
  }
}

/** Short label for the status bar and settings: `UTC` or the local IANA zone. */
export function displayTimeZoneLabel(zone: DisplayTimeZone = current): string {
  return zone === 'utc' ? 'UTC' : localTimeZoneName();
}

/** One formatter per zone, built on first use with the caller's options. */
export function zonedFormatter(
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions
): () => Intl.DateTimeFormat {
  const formatters: Partial<Record<DisplayTimeZone, Intl.DateTimeFormat>> = {};
  return () => {
    const zone = current;
    formatters[zone] ??= new Intl.DateTimeFormat(locale, {
      ...options,
      ...(zone === 'utc' ? { timeZone: 'UTC' } : {}),
    });
    return formatters[zone];
  };
}
