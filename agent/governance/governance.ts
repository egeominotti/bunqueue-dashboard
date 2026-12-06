import {
  auditOutcome,
  type GovernanceSurface,
  isMutatingRequest,
  READ_ONLY_ERROR,
  READ_ONLY_META_NAME,
} from '../../shared/governancePolicy';
import { AuditTrail, DEFAULT_AUDIT_CAPACITY } from './auditTrail';

/** Server-enforced operator policy shared by the dashboard server and the agent. */
export interface Governance {
  /** Block every state-changing request with 403, whatever the client does. */
  readOnly: boolean;
  audit: AuditTrail;
}

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);
const FALSE_VALUES = new Set(['', '0', 'false', 'no', 'off']);

/** Strict boolean: a typo must not silently leave a read-only deployment writable. */
export function parseReadOnlyFlag(raw: string | undefined): boolean {
  const value = (raw ?? '').trim().toLowerCase();
  if (TRUE_VALUES.has(value)) return true;
  if (FALSE_VALUES.has(value)) return false;
  throw new Error(`Invalid DASHBOARD_READ_ONLY value "${raw}": use 1/true or 0/false`);
}

function parseCapacity(raw: string | undefined): number {
  if (!raw?.trim()) return DEFAULT_AUDIT_CAPACITY;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < 10 || value > 100_000) {
    throw new Error(`Invalid DASHBOARD_AUDIT_CAPACITY "${raw}": use an integer from 10 to 100000`);
  }
  return value;
}

export function governanceFromEnv(env: Record<string, string | undefined>): Governance {
  return {
    readOnly: parseReadOnlyFlag(env.DASHBOARD_READ_ONLY),
    audit: new AuditTrail({
      capacity: parseCapacity(env.DASHBOARD_AUDIT_CAPACITY),
      filePath: env.DASHBOARD_AUDIT_LOG,
    }),
  };
}

// The dashboard server re-creates each bridged /agent request; it attributes the
// browser's address here so the agent can audit it. A WeakMap keyed on the exact
// Request object cannot be forged by a header and frees itself with the request.
const auditClients = new WeakMap<Request, string>();

export function attributeAuditClient(request: Request, client: string): void {
  auditClients.set(request, client);
}

export function auditClientOf(request: Request): string {
  return auditClients.get(request) ?? 'loopback';
}

/** First X-Forwarded-For hop when the proxy is trusted, else the socket address. */
export function clientAddress(
  request: Request,
  socketAddress: string | undefined,
  trustProxy: boolean
): string {
  if (trustProxy) {
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
  }
  return socketAddress || 'unknown';
}

/** Tell the browser about read-only mode before any script runs (the server still enforces it). */
export function withGovernanceMeta(html: string, governance: Governance): string {
  if (!governance.readOnly) return html;
  const tag = `<meta name="${READ_ONLY_META_NAME}" content="true" />`;
  return html.includes('</head>') ? html.replace('</head>', `${tag}</head>`) : `${tag}${html}`;
}

export function readOnlyBody(): { ok: false; error: string; readOnly: true } {
  return { ok: false, error: READ_ONLY_ERROR, readOnly: true };
}

/**
 * Enforce read-only mode and audit one request. `run` performs the real work and
 * is never called for a blocked request. Non-mutating requests pass straight through.
 */
export async function governRequest(
  governance: Governance,
  surface: GovernanceSurface,
  request: Request,
  path: string,
  client: string,
  run: () => Promise<Response>,
  blocked: () => Response
): Promise<Response> {
  if (!isMutatingRequest(surface, request.method, path)) return run();
  const at = Date.now();
  const base = { at, surface, method: request.method.toUpperCase(), path, client };
  if (governance.readOnly) {
    const response = blocked();
    governance.audit.record({ ...base, status: response.status, outcome: 'blocked', durationMs: 0 });
    return response;
  }
  const record = (status: number, failedInBody = false) =>
    governance.audit.record({
      ...base,
      status,
      outcome: failedInBody ? 'failed' : auditOutcome(status),
      durationMs: Math.max(0, Date.now() - at),
    });
  let response: Response;
  try {
    response = await run();
  } catch (error) {
    record(500);
    throw error;
  }
  if (auditOutcome(response.status) === 'ok' && isJsonResponse(response)) {
    // Bunqueue reports many failures as HTTP 200 `{ ok: false }`. Read a copy of
    // the body in the background so the caller gets the response without delay.
    void reportsFailure(response.clone()).then((failed) => record(response.status, failed));
  } else {
    record(response.status);
  }
  return response;
}

const MAX_AUDITED_BODY = 256 * 1024;

function isJsonResponse(response: Response): boolean {
  if (!response.body) return false;
  const length = Number(response.headers.get('content-length') ?? '0');
  return (
    (response.headers.get('content-type') ?? '').includes('json') && length <= MAX_AUDITED_BODY
  );
}

/** True when a JSON body says `{ ok: false }`; unreadable or oversized bodies count as success. */
async function reportsFailure(copy: { text(): Promise<string> }): Promise<boolean> {
  try {
    const text = await copy.text();
    if (text.length > MAX_AUDITED_BODY) return false;
    const body = JSON.parse(text) as { ok?: unknown } | null;
    return body !== null && typeof body === 'object' && body.ok === false;
  } catch {
    return false;
  }
}

/** `GET /agent/audit?limit=&after=` payload. */
export function auditResponseBody(governance: Governance, url: string): Record<string, unknown> {
  const params = new URL(url).searchParams;
  const limit = Number(params.get('limit') ?? '') || undefined;
  const after = Number(params.get('after') ?? '') || undefined;
  return { ok: true, readOnly: governance.readOnly, ...governance.audit.snapshot({ limit, after }) };
}
