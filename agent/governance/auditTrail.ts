import { appendFile, chmod, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  type AuditCounts,
  type AuditOutcomeFilter,
  countAuditOutcomes,
  matchesAuditFilter,
} from '../../shared/auditFilter';
import type { AuditEntry } from '../../shared/governancePolicy';

export const DEFAULT_AUDIT_CAPACITY = 1000;
const MAX_LIST_LIMIT = 1000;

export interface AuditTrailOptions {
  /** Entries kept in memory for the dashboard; the oldest are dropped first. */
  capacity?: number;
  /** Optional append-only JSON Lines file that keeps every entry across restarts. */
  filePath?: string;
  /** Clock override for tests. */
  now?: () => number;
  /** Where file sink failures are reported (once per failure streak). */
  onSinkError?: (error: unknown) => void;
}

export type AuditRecord = Omit<AuditEntry, 'seq'>;

export interface AuditQuery {
  /** Page size, 1 to 1000. */
  limit?: number;
  /** Only entries recorded after this sequence number. */
  after?: number;
  /** Matching entries to skip, newest first: `offset = page * limit`. */
  offset?: number;
  outcome?: AuditOutcomeFilter;
  /** Free text over action, target, client, request line and status. */
  query?: string;
}

export interface AuditSnapshot {
  entries: AuditEntry[];
  /** Entries that match the filters, across every page. */
  total: number;
  /** Outcomes of every entry kept in memory, whatever the filters. */
  counts: AuditCounts;
  capacity: number;
  persistent: boolean;
  /** Sequence number of the newest entry ever recorded (0 when empty). */
  latestSeq: number;
}

/**
 * Operator audit trail: one entry per state-changing request handled by the
 * dashboard server or the control agent. Memory holds a bounded window for the
 * UI; the optional file sink is the durable record. File failures never fail
 * the audited request: they are reported once and retried on the next entry.
 */
export class AuditTrail {
  readonly capacity: number;
  readonly filePath: string | undefined;
  private readonly entries: AuditEntry[] = [];
  private readonly totals = new Map<string, number>();
  private seq = 0;
  private writes: Promise<void> = Promise.resolve();
  private sinkReady: Promise<void> | null = null;
  private sinkFailing = false;
  private readonly onSinkError: (error: unknown) => void;

  constructor(options: AuditTrailOptions = {}) {
    const capacity = Math.floor(options.capacity ?? DEFAULT_AUDIT_CAPACITY);
    this.capacity = Number.isFinite(capacity) && capacity > 0 ? capacity : DEFAULT_AUDIT_CAPACITY;
    this.filePath = options.filePath?.trim() ? resolve(options.filePath.trim()) : undefined;
    this.onSinkError =
      options.onSinkError ??
      ((error) => console.error(`[audit] could not write ${this.filePath}:`, error));
  }

  record(record: AuditRecord): AuditEntry {
    const entry: AuditEntry = { seq: ++this.seq, ...record };
    const key = `${entry.surface}|${entry.outcome}`;
    this.totals.set(key, (this.totals.get(key) ?? 0) + 1);
    this.entries.push(entry);
    if (this.entries.length > this.capacity) this.entries.splice(0, this.entries.length - this.capacity);
    if (this.filePath) this.persist(entry, this.filePath);
    return entry;
  }

  /**
   * Newest first. `after` returns only entries recorded after that sequence number;
   * `outcome` and `query` filter, and `offset` with `limit` pages through the matches.
   */
  snapshot(options: AuditQuery = {}): AuditSnapshot {
    const limit = Math.min(MAX_LIST_LIMIT, Math.max(1, Math.floor(options.limit ?? MAX_LIST_LIMIT)));
    const offset = Math.max(0, Math.floor(options.offset ?? 0));
    const after = options.after ?? 0;
    const outcome = options.outcome ?? 'all';
    const query = options.query ?? '';
    const entries: AuditEntry[] = [];
    let total = 0;
    for (let index = this.entries.length - 1; index >= 0; index--) {
      const entry = this.entries[index];
      if (!entry || entry.seq <= after) break;
      if (!matchesAuditFilter(entry, query, outcome)) continue;
      if (total >= offset && entries.length < limit) entries.push(entry);
      total += 1;
    }
    return {
      entries,
      total,
      counts: countAuditOutcomes(this.entries),
      capacity: this.capacity,
      persistent: Boolean(this.filePath),
      latestSeq: this.seq,
    };
  }

  /** Changes recorded since start, by surface and outcome (never trimmed, for metrics). */
  counts(): Array<{ surface: string; outcome: string; count: number }> {
    return [...this.totals].map(([key, count]) => {
      const [surface = '', outcome = ''] = key.split('|');
      return { surface, outcome, count };
    });
  }

  /** Resolves once every queued file write has settled (for shutdown and tests). */
  flush(): Promise<void> {
    return this.writes;
  }

  private persist(entry: AuditEntry, filePath: string): void {
    const line = `${JSON.stringify(entry)}\n`;
    this.writes = this.writes
      .then(async () => {
        this.sinkReady ??= prepareSink(filePath);
        await this.sinkReady;
        await appendFile(filePath, line, { encoding: 'utf8', mode: 0o600 });
        this.sinkFailing = false;
      })
      .catch((error: unknown) => {
        this.sinkReady = null;
        if (!this.sinkFailing) this.onSinkError(error);
        this.sinkFailing = true;
      });
  }
}

async function prepareSink(filePath: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
  // Create with owner-only permissions; tighten an existing file the same way.
  await appendFile(filePath, '', { encoding: 'utf8', mode: 0o600 });
  await chmod(filePath, 0o600);
}
