/**
 * Two backup "failures" are expected states, not faults:
 * - the server has no S3 settings yet: the Bunqueue CLI rejects the empty
 *   configuration and lists each required variable;
 * - the dashboard is attached to an external broker: the agent refuses every
 *   backup command because it cannot prove that broker's state.
 */
export type BackupAvailability =
  | { kind: 'not-configured'; missing: string[] }
  | { kind: 'external' };

const NOT_CONFIGURED_HEADER = /^S3 configuration invalid:\s*/;
const REQUIRED_LINE = /^-\s*(S3_[A-Z0-9_]+) is required$/;
const EXTERNAL_MODE = /disabled in external mode \(BUNQUEUE_MANAGED=0\)/;

function missingVariables(message: string): string[] | null {
  if (!NOT_CONFIGURED_HEADER.test(message)) return null;
  const lines = message
    .replace(NOT_CONFIGURED_HEADER, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const names = lines.map((line) => REQUIRED_LINE.exec(line)?.[1]);
  if (names.length === 0 || names.some((name) => !name)) return null;
  return names as string[];
}

/** Classify the panel's errors; `null` means at least one is a real failure. */
export function classifyBackupErrors(errors: readonly string[]): BackupAvailability | null {
  if (errors.length === 0) return null;
  if (errors.every((error) => EXTERNAL_MODE.test(error))) return { kind: 'external' };
  const missing = new Set<string>();
  for (const error of errors) {
    const names = missingVariables(error);
    if (!names) return null;
    for (const name of names) missing.add(name);
  }
  return { kind: 'not-configured', missing: [...missing] };
}
