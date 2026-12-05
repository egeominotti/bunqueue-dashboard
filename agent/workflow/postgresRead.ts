import { SQL } from 'bun';
import { decodeWorkflowObject, decodeWorkflowValue, jsonSafeWorkflowValue } from './codec';
import type { WorkflowPostgresConfig } from './runtimeConfig';
import {
  WORKFLOW_LIMITS,
  WORKFLOW_STATES,
  type WorkflowExecutionDetail,
  type WorkflowExecutionState,
  type WorkflowListOptions,
  type WorkflowPage,
  type WorkflowRow,
  type WorkflowStats,
  type WorkflowStoreKind,
} from './types';
import { assertWorkflowRow, assertWorkflowSteps, validWorkflowState } from './validation';

const ACTIVE_TABLE = 'bunqueue_workflow_executions';
const ARCHIVE_TABLE = 'bunqueue_workflow_executions_archive';

interface PgRowRaw {
  id: string;
  workflow_name: string;
  state: string;
  current_node_index: number | string;
  created_at: number | string;
  updated_at: number | string;
  archived_at?: number | string | null;
  meta?: Uint8Array | Buffer | null;
  needs_rollback?: boolean | number | null;
  idempotency_key?: string | null;
  definition_hash?: string | null;
  input?: Uint8Array | Buffer | null;
  steps?: Uint8Array | Buffer | null;
  resolved_steps?: Uint8Array | Buffer | null;
  signals?: Uint8Array | Buffer | null;
}

function asBytes(value: Uint8Array | Buffer | null | undefined): Uint8Array | null {
  if (value === null || value === undefined) return null;
  return value instanceof Uint8Array
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : null;
}

function toWorkflowRow(raw: PgRowRaw): WorkflowRow {
  return {
    id: String(raw.id),
    workflow_name: String(raw.workflow_name),
    state: String(raw.state),
    current_node_index: Number(raw.current_node_index),
    created_at: Number(raw.created_at),
    updated_at: Number(raw.updated_at),
    ...(raw.archived_at !== undefined && raw.archived_at !== null
      ? { archived_at: Number(raw.archived_at) }
      : {}),
    meta: asBytes(raw.meta),
    needs_rollback: raw.needs_rollback ?? null,
    idempotency_key: raw.idempotency_key ?? null,
    definition_hash: raw.definition_hash ?? null,
  };
}

export type PgQueryRunner = <T>(
  pg: WorkflowPostgresConfig,
  operation: (sql: SQL, namespace: string) => Promise<T>
) => Promise<T>;

async function withPg<T>(
  pg: WorkflowPostgresConfig,
  operation: (sql: SQL, namespace: string) => Promise<T>
): Promise<T> {
  const sql = new SQL({ url: pg.url, max: 2, idleTimeout: 5, connectionTimeout: 5 });
  try {
    return await operation(sql, pg.namespace);
  } finally {
    await sql.close().catch(() => undefined);
  }
}

async function tableExists(sql: SQL, name: string): Promise<boolean> {
  const rows = await sql<Array<{ reg: string | null }>>`SELECT to_regclass(${name}) AS reg`;
  return Boolean(rows[0]?.reg);
}

export async function workflowStatsPostgres(
  pg: WorkflowPostgresConfig,
  run: PgQueryRunner = withPg
): Promise<WorkflowStats> {
  const states = Object.fromEntries(WORKFLOW_STATES.map((s) => [s, 0])) as Record<
    WorkflowExecutionState,
    number
  >;
  return run(pg, async (sql, ns) => {
    const hasActive = await tableExists(sql, ACTIVE_TABLE);
    if (!hasActive) {
      return { available: false, activeTotal: 0, archiveTotal: 0, states, workflowNames: [] };
    }
    const hasArchive = await tableExists(sql, ARCHIVE_TABLE);
    const grouped = await sql<Array<{ state: string; cnt: string | number }>>`
      SELECT state, COUNT(*)::bigint AS cnt
      FROM bunqueue_workflow_executions
      WHERE namespace = ${ns}
      GROUP BY state
    `;
    let activeTotal = 0;
    for (const row of grouped) {
      const count = Number(row.cnt);
      if (!validWorkflowState(row.state)) {
        throw new Error('Workflow store contains an unknown execution state');
      }
      states[row.state] = count;
      activeTotal += count;
    }
    const nameRows = hasArchive
      ? await sql<Array<{ workflow_name: string }>>`
          SELECT workflow_name FROM (
            SELECT workflow_name FROM bunqueue_workflow_executions WHERE namespace = ${ns}
            UNION
            SELECT workflow_name FROM bunqueue_workflow_executions_archive WHERE namespace = ${ns}
          ) AS names ORDER BY workflow_name LIMIT 500
        `
      : await sql<Array<{ workflow_name: string }>>`
          SELECT DISTINCT workflow_name
          FROM bunqueue_workflow_executions
          WHERE namespace = ${ns}
          ORDER BY workflow_name LIMIT 500
        `;
    const archiveTotal = hasArchive
      ? Number(
          (
            await sql<Array<{ cnt: string | number }>>`
              SELECT COUNT(*)::bigint AS cnt
              FROM bunqueue_workflow_executions_archive
              WHERE namespace = ${ns}
            `
          )[0]?.cnt ?? 0
        )
      : 0;
    return {
      available: true,
      activeTotal,
      archiveTotal,
      states,
      workflowNames: nameRows.map((r) => String(r.workflow_name)),
    };
  });
}

export async function workflowExecutionsPostgres(
  pg: WorkflowPostgresConfig,
  options: WorkflowListOptions = {},
  run: PgQueryRunner = withPg
): Promise<WorkflowPage> {
  const kind = options.kind ?? 'active';
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > WORKFLOW_LIMITS.page) {
    throw new Error(`Workflow limit must be an integer between 1 and ${WORKFLOW_LIMITS.page}`);
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > WORKFLOW_LIMITS.offset) {
    throw new Error(`Workflow offset must be an integer between 0 and ${WORKFLOW_LIMITS.offset}`);
  }
  if (
    options.state !== undefined &&
    options.state !== 'compensation' &&
    !validWorkflowState(options.state)
  ) {
    throw new Error('Unknown workflow execution state');
  }
  return run(pg, async (sql, ns) => {
    const table = kind === 'archive' ? ARCHIVE_TABLE : ACTIVE_TABLE;
    if (!(await tableExists(sql, table))) {
      return { available: false, executions: [], total: 0, limit, offset };
    }
    const name = options.workflowName ?? null;
    const state = options.state ?? null;
    const isComp = state === 'compensation';
    const exactState = isComp ? null : state;
    const rows =
      kind === 'archive'
        ? await sql<PgRowRaw[]>`
            SELECT id, workflow_name, state, current_node_index, created_at, updated_at,
                   archived_at, meta, idempotency_key, definition_hash
            FROM bunqueue_workflow_executions_archive
            WHERE namespace = ${ns}
              AND (${name}::text IS NULL OR workflow_name = ${name})
              AND (${isComp}::boolean = FALSE OR state IN ('compensating', 'compensation-stuck'))
              AND (${exactState}::text IS NULL OR state = ${exactState})
            ORDER BY created_at DESC, id DESC
            LIMIT ${limit} OFFSET ${offset}
          `
        : await sql<PgRowRaw[]>`
            SELECT id, workflow_name, state, current_node_index, created_at, updated_at,
                   meta, needs_rollback, idempotency_key, definition_hash
            FROM bunqueue_workflow_executions
            WHERE namespace = ${ns}
              AND (${name}::text IS NULL OR workflow_name = ${name})
              AND (${isComp}::boolean = FALSE OR state IN ('compensating', 'compensation-stuck'))
              AND (${exactState}::text IS NULL OR state = ${exactState})
            ORDER BY created_at DESC, id DESC
            LIMIT ${limit} OFFSET ${offset}
          `;
    const countRows =
      kind === 'archive'
        ? await sql<Array<{ cnt: string | number }>>`
            SELECT COUNT(*)::bigint AS cnt
            FROM bunqueue_workflow_executions_archive
            WHERE namespace = ${ns}
              AND (${name}::text IS NULL OR workflow_name = ${name})
              AND (${isComp}::boolean = FALSE OR state IN ('compensating', 'compensation-stuck'))
              AND (${exactState}::text IS NULL OR state = ${exactState})
          `
        : await sql<Array<{ cnt: string | number }>>`
            SELECT COUNT(*)::bigint AS cnt
            FROM bunqueue_workflow_executions
            WHERE namespace = ${ns}
              AND (${name}::text IS NULL OR workflow_name = ${name})
              AND (${isComp}::boolean = FALSE OR state IN ('compensating', 'compensation-stuck'))
              AND (${exactState}::text IS NULL OR state = ${exactState})
          `;
    return {
      available: true,
      executions: rows.map((row) => assertWorkflowRow(toWorkflowRow(row))),
      total: Number(countRows[0]?.cnt ?? 0),
      limit,
      offset,
    };
  });
}

export async function workflowExecutionPostgres(
  pg: WorkflowPostgresConfig,
  id: string,
  kind: WorkflowStoreKind = 'active',
  run: PgQueryRunner = withPg
): Promise<WorkflowExecutionDetail | null> {
  if (!id || id.length > 1024) {
    throw new Error('Workflow execution id must contain 1–1024 characters');
  }
  return run(pg, async (sql, ns) => {
    const table = kind === 'archive' ? ARCHIVE_TABLE : ACTIVE_TABLE;
    if (!(await tableExists(sql, table))) return null;
    const rows =
      kind === 'archive'
        ? await sql<PgRowRaw[]>`
            SELECT * FROM bunqueue_workflow_executions_archive
            WHERE namespace = ${ns} AND id = ${id} LIMIT 1
          `
        : await sql<PgRowRaw[]>`
            SELECT * FROM bunqueue_workflow_executions
            WHERE namespace = ${ns} AND id = ${id} LIMIT 1
          `;
    const raw = rows[0];
    if (!raw) return null;
    const summary = assertWorkflowRow(toWorkflowRow(raw));
    const input = jsonSafeWorkflowValue(
      decodeWorkflowValue(asBytes(raw.input), WORKFLOW_LIMITS.detailBlob, 'input')
    );
    const steps = assertWorkflowSteps(
      jsonSafeWorkflowValue(
        decodeWorkflowObject(asBytes(raw.steps), WORKFLOW_LIMITS.detailBlob, 'steps')
      )
    );
    const resolved = jsonSafeWorkflowValue(
      decodeWorkflowValue(asBytes(raw.resolved_steps), WORKFLOW_LIMITS.detailBlob, 'resolved steps')
    );
    const signals = jsonSafeWorkflowValue(
      decodeWorkflowObject(asBytes(raw.signals), WORKFLOW_LIMITS.detailBlob, 'signals')
    ) as Record<string, unknown>;
    const meta = decodeWorkflowObject(asBytes(raw.meta), WORKFLOW_LIMITS.metaBlob, 'meta');
    if (
      resolved != null &&
      (!Array.isArray(resolved) || resolved.some((item) => typeof item !== 'string'))
    ) {
      throw new Error('Workflow resolved steps must decode to a string array');
    }
    return {
      ...summary,
      input,
      steps,
      ...(resolved ? { resolvedSteps: resolved as string[] } : {}),
      signals,
      ...(meta.decisions && typeof meta.decisions === 'object'
        ? { decisions: jsonSafeWorkflowValue(meta.decisions) as Record<string, unknown> }
        : {}),
      ...(typeof meta.committedAt === 'number' ? { committedAt: meta.committedAt } : {}),
    };
  });
}
