/**
 * Operator governance shared by the dashboard server, the control agent and
 * the browser: which requests change state (read-only mode blocks them and the
 * audit trail records them) and how an audited request reads to a human.
 *
 * Paths are relative to their surface: `/queues/orders/pause` for `/api`,
 * `/control/stop` for `/agent`.
 */

export type GovernanceSurface = 'api' | 'agent';

export const READ_ONLY_ERROR =
  'Read-only mode: this dashboard does not allow changes. Ask an administrator to make this change.';

/** `<meta name>` the dashboard server injects into index.html in read-only mode. */
export const READ_ONLY_META_NAME = 'bunqueue-dashboard-read-only';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** POST endpoints that only read: they never change broker or agent state. */
const READ_ONLY_POSTS: Record<GovernanceSurface, readonly RegExp[]> = {
  api: [/^\/jobs\/[^/]+\/wait$/],
  agent: [/^\/db\/query$/, /^\/flows\/results$/],
};

export function isMutatingRequest(
  surface: GovernanceSurface,
  method: string,
  path: string
): boolean {
  const verb = method.toUpperCase();
  if (SAFE_METHODS.has(verb)) return false;
  if (verb === 'POST' && READ_ONLY_POSTS[surface].some((pattern) => pattern.test(path))) {
    return false;
  }
  return true;
}

export type AuditOutcome = 'ok' | 'failed' | 'blocked';

export interface AuditEntry {
  /** Monotonic per process, so a client can ask for entries after the last one it saw. */
  seq: number;
  /** Epoch milliseconds when the request arrived. */
  at: number;
  surface: GovernanceSurface;
  method: string;
  /** Surface-relative path without the query string. */
  path: string;
  status: number;
  outcome: AuditOutcome;
  durationMs: number;
  /** Client address as seen by the dashboard server, or `loopback` for direct agent calls. */
  client: string;
  /** Server-managed broker (`DASHBOARD_BROKERS` id) the change went to; absent for `/api`. */
  broker?: string;
}

export function auditOutcome(status: number, blocked = false): AuditOutcome {
  if (blocked) return 'blocked';
  return status >= 200 && status < 400 ? 'ok' : 'failed';
}

export interface AuditAction {
  /** Short verb phrase, such as "Pause queue". */
  action: string;
  /** Queue, job, cron, workflow or other object the action targeted, when known. */
  target?: string;
}

type Describer = [
  method: string,
  pattern: RegExp,
  describe: string | ((match: RegExpMatchArray) => AuditAction),
];

function decode(segment: string | undefined): string | undefined {
  if (segment === undefined) return undefined;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const on =
  (action: string) =>
  (match: RegExpMatchArray): AuditAction => ({ action, target: decode(match[1]) });

// Mirrors the mutating calls in src/lib/bq/*.ts and the agent routers.
const API_DESCRIBERS: Describer[] = [
  ['POST', /^\/queues\/([^/]+)\/pause$/, on('Pause queue')],
  ['POST', /^\/queues\/([^/]+)\/resume$/, on('Resume queue')],
  ['POST', /^\/queues\/([^/]+)\/drain$/, on('Drain queue')],
  ['POST', /^\/queues\/([^/]+)\/clean$/, on('Clean queue')],
  ['POST', /^\/queues\/([^/]+)\/obliterate$/, on('Obliterate queue')],
  ['POST', /^\/queues\/([^/]+)\/promote-jobs$/, on('Promote delayed jobs')],
  ['POST', /^\/queues\/([^/]+)\/dlq\/purge$/, on('Purge dead letter queue')],
  ['POST', /^\/queues\/([^/]+)\/jobs$/, on('Add job')],
  ['POST', /^\/queues\/([^/]+)\/jobs\/bulk$/, on('Add jobs in bulk')],
  ['POST', /^\/queues\/([^/]+)\/jobs\/pull-batch$/, on('Pull jobs')],
  ['PUT', /^\/queues\/([^/]+)\/rate-limit$/, on('Set rate limit')],
  ['DELETE', /^\/queues\/([^/]+)\/rate-limit$/, on('Clear rate limit')],
  ['PUT', /^\/queues\/([^/]+)\/concurrency$/, on('Set concurrency limit')],
  ['DELETE', /^\/queues\/([^/]+)\/concurrency$/, on('Clear concurrency limit')],
  ['PUT', /^\/queues\/([^/]+)\/stall-config$/, on('Update stall policy')],
  ['PUT', /^\/queues\/([^/]+)\/dlq-config$/, on('Update DLQ policy')],
  ['POST', /^\/jobs\/ack-batch$/, 'Acknowledge jobs'],
  ['POST', /^\/jobs\/([^/]+)\/promote$/, on('Promote job')],
  ['POST', /^\/jobs\/([^/]+)\/discard$/, on('Discard job')],
  ['POST', /^\/jobs\/([^/]+)\/move-to-wait$/, on('Retry job')],
  ['POST', /^\/jobs\/([^/]+)\/move-to-delayed$/, on('Delay job')],
  ['PUT', /^\/jobs\/([^/]+)\/delay$/, on('Change job delay')],
  ['POST', /^\/jobs\/([^/]+)\/fail$/, on('Fail job')],
  ['POST', /^\/jobs\/([^/]+)\/logs$/, on('Add job log')],
  ['DELETE', /^\/jobs\/([^/]+)\/logs$/, on('Clear job logs')],
  ['POST', /^\/jobs\/([^/]+)\/progress$/, on('Update job progress')],
  ['PUT', /^\/jobs\/([^/]+)\/priority$/, on('Change job priority')],
  ['PUT', /^\/jobs\/([^/]+)\/data$/, on('Edit job data')],
  ['DELETE', /^\/jobs\/([^/]+)$/, on('Cancel job')],
  ['POST', /^\/crons$/, 'Create cron'],
  ['DELETE', /^\/crons\/([^/]+)$/, on('Delete cron')],
  ['POST', /^\/webhooks$/, 'Add webhook'],
  ['DELETE', /^\/webhooks\/([^/]+)$/, on('Remove webhook')],
  ['PUT', /^\/webhooks\/([^/]+)\/enabled$/, on('Enable or disable webhook')],
  ['DELETE', /^\/workers\/([^/]+)$/, on('Remove worker')],
  ['POST', /^\/gc$/, 'Compact server memory'],
];

const AGENT_DESCRIBERS: Describer[] = [
  ['POST', /^\/control\/start$/, 'Start server'],
  ['POST', /^\/control\/stop$/, 'Stop server'],
  ['POST', /^\/control\/restart$/, 'Restart server'],
  ['POST', /^\/control\/reload-tls$/, 'Reload TLS certificates'],
  ['PUT', /^\/control\/config$/, 'Update server configuration'],
  ['POST', /^\/backup\/configure$/, 'Configure S3 backups'],
  ['POST', /^\/backup\/now$/, 'Create backup'],
  ['POST', /^\/backup\/restore$/, 'Restore backup'],
  ['POST', /^\/flows\/create$/, 'Create flow'],
  [
    'POST',
    /^\/flows\/jobs\/([^/]+)\/([A-Za-z]+)$/,
    (m) => ({ action: `Flow job ${m[2]}`, target: decode(m[1]) }),
  ],
  ['POST', /^\/workflows\/runtime\/initialize$/, 'Initialize workflow engine'],
  ['POST', /^\/workflows\/runtime\/reload$/, 'Reload workflow definitions'],
  ['POST', /^\/workflows\/start$/, 'Start workflow'],
  ['POST', /^\/workflows\/recover$/, 'Recover workflows'],
  ['POST', /^\/workflows\/archive$/, 'Archive workflows'],
  ['POST', /^\/workflows\/cleanup$/, 'Clean up workflows'],
  ['POST', /^\/workflows\/([^/]+)\/signal$/, on('Signal workflow')],
  ['POST', /^\/workflows\/([^/]+)\/cancel$/, on('Cancel workflow')],
  ['POST', /^\/workflows\/([^/]+)\/resume-compensation$/, on('Resume compensation')],
  ['POST', /^\/workflows\/([^/]+)\/abandon-compensation$/, on('Abandon compensation')],
  [
    'POST',
    /^\/queue-operations\/([^/]+)\/(groups\/[a-z/-]+|deduplication\/remove|events\/trim)$/,
    (m) => ({ action: `Queue ${(m[2] ?? '').replaceAll('/', ' ')}`, target: decode(m[1]) }),
  ],
];

/** Human description of an audited request; unknown routes fall back to `METHOD /surface/path`. */
export function describeAuditAction(
  surface: GovernanceSurface,
  method: string,
  path: string
): AuditAction {
  const verb = method.toUpperCase();
  const describers = surface === 'api' ? API_DESCRIBERS : AGENT_DESCRIBERS;
  for (const [describerMethod, pattern, describe] of describers) {
    if (describerMethod !== verb) continue;
    const match = path.match(pattern);
    if (!match) continue;
    return typeof describe === 'string' ? { action: describe } : describe(match);
  }
  return { action: `${method.toUpperCase()} /${surface}${path}` };
}
