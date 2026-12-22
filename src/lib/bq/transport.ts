import {
  type ConnectionProfileTarget,
  getAgentAuthHeaders,
  getAgentBaseUrl,
  getAuthHeaders,
  getBaseUrl,
} from '@/components/dashboard/stores/connectionStore';
import {
  SAFE_DEFAULT_BASE_URL,
  safeTarget,
  safeToken,
} from '@/components/dashboard/stores/connectionTarget';
export { resolveAgentBase, SAFE_AGENT_BASE } from '@/components/dashboard/stores/connectionTarget';
import type { JobFull } from '../bqTypes';
import {
  isMutatingRequest,
  isReadOnlyDashboard,
  markReadOnlyFromServer,
  READ_ONLY_ERROR,
} from '../governance';
import { explainOriginRefusal } from '../originRefusal';
import { opaqueHttpPathSegment } from '../upstreamPaths';

export class BqError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'BqError';
  }
}

let requestTimeoutMs = 30_000;
export const getRequestTimeoutMs = () => requestTimeoutMs;
export function setRequestTimeoutMs(ms: number): void {
  requestTimeoutMs = ms;
}

export async function call<T>(
  base: string,
  path: string,
  headers: Record<string, string>,
  init?: RequestInit,
  strict = true,
  authScope: 'server' | 'agent' = 'server',
  acceptedStatuses: readonly number[] = [],
  timeoutMs = requestTimeoutMs,
  responseFormat: 'json' | 'text' = 'json'
): Promise<T> {
  const surface = authScope === 'agent' ? 'agent' : 'api';
  const route = path.split('?')[0] ?? path;
  if (isReadOnlyDashboard(base) && isMutatingRequest(surface, init?.method ?? 'GET', route)) {
    throw new BqError(READ_ONLY_ERROR, 403);
  }
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
  const requestHeaders = new Headers(headers);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, name) => {
      requestHeaders.set(name, value);
    });
  }
  if (init?.body != null && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(base + path, { ...init, headers: requestHeaders, signal });
  } catch (error) {
    if (
      (deadline.aborted && !init?.signal?.aborted) ||
      (!init?.signal?.aborted && (error as { name?: string } | null)?.name === 'TimeoutError')
    ) {
      throw new BqError('Request timed out', 0);
    }
    throw error;
  }

  if (!response.ok && !acceptedStatuses.includes(response.status)) {
    let message = `HTTP ${response.status}`;
    try {
      const errorBody = (await response.json()) as { error?: unknown; readOnly?: unknown };
      if (typeof errorBody?.error === 'string' && errorBody.error) {
        message = explainOriginRefusal(errorBody.error);
      }
      if (response.status === 403 && errorBody?.readOnly === true) markReadOnlyFromServer(base);
    } catch {
      // Preserve the HTTP status for non-JSON errors.
    }
    if (response.status === 401 && typeof window !== 'undefined') {
      const EventCtor = window.CustomEvent ?? CustomEvent;
      window.dispatchEvent(
        new EventCtor('auth:required', {
          detail: {
            scope: authScope,
            auth: requestHeaders.get('Authorization') ?? undefined,
            target: base,
          },
        })
      );
    }
    throw new BqError(message, response.status);
  }
  if (response.status === 204) return undefined as T;

  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    if (deadline.aborted && !init?.signal?.aborted) throw new BqError('Request timed out', 0);
    throw error;
  }
  if (responseFormat === 'text') return text as T;
  if (!text) return undefined as T;
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new BqError(`Invalid JSON response (HTTP ${response.status})`, response.status);
  }
  if (strict && data && typeof data === 'object' && (data as { ok?: unknown }).ok === false) {
    const rawErr = (data as { error?: unknown }).error;
    throw new BqError(
      typeof rawErr === 'string' && rawErr ? rawErr : 'Operation failed',
      response.status
    );
  }
  return data;
}

export const srv = <T>(
  path: string,
  init?: RequestInit,
  strict = true,
  acceptedStatuses: readonly number[] = [],
  timeoutMs = requestTimeoutMs,
  responseFormat: 'json' | 'text' = 'json'
): Promise<T> =>
  call<T>(
    getBaseUrl(),
    path,
    getAuthHeaders(),
    init,
    strict,
    'server',
    acceptedStatuses,
    timeoutMs,
    responseFormat
  );

export const getAgentBase = () => getAgentBaseUrl();
export const agentRequest = <T>(
  path: string,
  init?: RequestInit,
  timeoutMs = requestTimeoutMs
): Promise<T> =>
  call<T>(getAgentBase(), path, getAgentAuthHeaders(), init, true, 'agent', [], timeoutMs);

export const body = (method: string, value?: unknown): RequestInit => ({
  method,
  body: value === undefined ? undefined : JSON.stringify(value),
});
export const BULK_TIMEOUT_MS = 300_000;
export const bulkBody = (method: string, value?: unknown): RequestInit => body(method, value);

export interface ServerRequestTarget {
  readonly baseUrl: string;
}

export interface AgentRequestTarget {
  readonly baseUrl: string;
}

const serverHeaders = new WeakMap<ServerRequestTarget, Readonly<Record<string, string>>>();
const agentHeaders = new WeakMap<AgentRequestTarget, Readonly<Record<string, string>>>();

export function captureServerRequestTarget(profile?: ConnectionProfileTarget): ServerRequestTarget {
  const baseUrl = profile ? safeTarget(profile.baseUrl, SAFE_DEFAULT_BASE_URL) : getBaseUrl();
  const target = Object.freeze({ baseUrl });
  const normalizedToken = profile ? safeToken(profile.token) : '';
  const headers = profile
    ? normalizedToken
      ? { Authorization: `Bearer ${normalizedToken}` }
      : {}
    : getAuthHeaders();
  serverHeaders.set(target, Object.freeze({ ...headers }));
  return target;
}

export function captureAgentRequestTarget(): AgentRequestTarget {
  const target = Object.freeze({ baseUrl: getAgentBase() });
  agentHeaders.set(target, Object.freeze({ ...getAgentAuthHeaders() }));
  return target;
}

export function serverHeadersFor(target: ServerRequestTarget): Readonly<Record<string, string>> {
  const headers = serverHeaders.get(target);
  if (!headers) throw new TypeError('Invalid server request target.');
  return headers;
}

export function agentHeadersFor(target: AgentRequestTarget): Readonly<Record<string, string>> {
  const headers = agentHeaders.get(target);
  if (!headers) throw new TypeError('Invalid agent request target.');
  return headers;
}

function sameHeaders(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>>
) {
  const entries = Object.entries(left);
  return (
    entries.length === Object.keys(right).length &&
    entries.every(([key, value]) => right[key] === value)
  );
}

export function assertCurrentServerRequestTarget(target: ServerRequestTarget): void {
  const captured = serverHeadersFor(target);
  if (target.baseUrl !== getBaseUrl() || !sameHeaders(captured, getAuthHeaders())) {
    throw new Error(
      `Server connection changed after confirmation was requested for ${target.baseUrl}; action refused.`
    );
  }
}

export async function getJobAtTarget(
  target: ServerRequestTarget,
  id: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; job: JobFull }> {
  signal?.throwIfAborted();
  const result = await call<{ ok: boolean; job: JobFull }>(
    target.baseUrl,
    `/jobs/${opaqueHttpPathSegment(id)}`,
    { ...serverHeadersFor(target) },
    signal ? { signal } : undefined
  );
  signal?.throwIfAborted();
  return result;
}
