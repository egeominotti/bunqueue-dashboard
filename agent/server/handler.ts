import { terminateDatabaseProcesses } from '../db/processWorker';
import { BunqueueBackupRunner, type BackupRunnerPort } from '../backup/runner';
import type { ProcessManager } from '../manager';
import { QueueOperationsRuntime } from '../queue/runtime';
import type { QueueOperationsPort } from '../queue/types';
import { RelayInspectorRuntime } from '../relay/runtime';
import type { RelayInspectorPort } from '../relay/types';
import { WorkflowRuntime, type WorkflowRuntimePort } from '../workflow/runtime';
import {
  auditClientOf,
  auditResponseBody,
  governRequest,
  readOnlyBody,
} from '../governance/governance';
import { tooManyAttemptsBody } from '../governance/authLimiter';
import { resolveManagedTargetPolicy } from '../managedTarget';
import { errorMessage, errorStatus } from './errors';
import { MANAGED_CONTROL_TARGET } from './controlTarget';
import { AgentLifecycleGate, type AgentLifecyclePort } from './lifecycle';
import { corsHeaders, isHostAllowed, isOriginAllowed, tokenOk } from './policy';
import { routeAgentRequest } from './router';
import type { AgentFetchHandler, AgentOptions, RouteResponse } from './types';

function responseOf(
  result: RouteResponse | Response | null,
  origin: string | null,
  allowedOrigins: string[]
): Response {
  if (result instanceof Response) return result;
  const routed = result ?? { status: 404, body: { ok: false, error: 'Not found' } };
  return new Response(JSON.stringify(routed.body), {
    status: routed.status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin, allowedOrigins),
    },
  });
}

/** Build a network-independent request handler with persistent SDK resources. */
export function createFetchHandler(
  manager: ProcessManager,
  options: AgentOptions,
  runtime: WorkflowRuntimePort = new WorkflowRuntime(),
  backupRunner: BackupRunnerPort = new BunqueueBackupRunner(),
  queueRuntime: QueueOperationsPort = new QueueOperationsRuntime(),
  lifecycle: AgentLifecyclePort = new AgentLifecycleGate(),
  relayRuntime: RelayInspectorPort = new RelayInspectorRuntime()
): AgentFetchHandler {
  const {
    allowedOrigins,
    allowedHosts,
    token,
    requireTokenForAll = false,
    controlTarget = MANAGED_CONTROL_TARGET,
    governance,
  } = options;
  const managedTargetPolicy = resolveManagedTargetPolicy(
    options.managedProxyPath,
    options.managedProxyUrl
  );
  const shutdownAbort = new AbortController();
  const effectiveShutdownSignal = options.shutdownSignal
    ? AbortSignal.any([shutdownAbort.signal, options.shutdownSignal])
    : shutdownAbort.signal;
  const json = (body: unknown, status: number, origin: string | null) =>
    responseOf({ body, status }, origin, allowedOrigins);

  const handle = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const method = request.method;
    const origin = request.headers.get('origin');
    if (!isHostAllowed(request.headers.get('host'), allowedHosts)) {
      return json({ ok: false, error: 'Host not allowed' }, 403, origin);
    }
    if (!isOriginAllowed(origin, allowedOrigins)) {
      return json({ ok: false, error: 'Origin not allowed' }, 403, origin);
    }
    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
    }
    const mutating = method === 'POST' || method === 'PUT';
    const configurationRead =
      pathname === '/control/config' || pathname === '/control/status' || pathname === '/audit';
    const authRequired = requireTokenForAll || ((mutating || configurationRead) && Boolean(token));
    if (authRequired) {
      const limiter = governance?.authLimiter;
      const client = auditClientOf(request);
      const lock = limiter?.check(client);
      if (lock?.locked) {
        const refused = json(tooManyAttemptsBody(lock.retryAfterSeconds), 429, origin);
        refused.headers.set('Retry-After', String(lock.retryAfterSeconds));
        return refused;
      }
      if (!tokenOk(request, token)) {
        limiter?.fail(client);
        return json({ ok: false, error: 'Unauthorized' }, 401, origin);
      }
      limiter?.succeed(client);
    }
    if (governance && pathname === '/audit' && method === 'GET') {
      return json(auditResponseBody(governance, request.url), 200, origin);
    }
    if (!governance) return dispatch(request, pathname, method, origin);
    return governRequest(
      governance,
      'agent',
      request,
      pathname,
      auditClientOf(request),
      () => dispatch(request, pathname, method, origin),
      () => json(readOnlyBody(), 403, origin)
    );
  };

  const dispatch = async (
    request: Request,
    pathname: string,
    method: string,
    origin: string | null
  ): Promise<Response> => {
    try {
      lifecycle.assertOpen();
      const result = await routeAgentRequest(
        request,
        pathname,
        method,
        manager,
        runtime,
        backupRunner,
        queueRuntime,
        relayRuntime,
        lifecycle,
        origin,
        allowedOrigins,
        controlTarget,
        managedTargetPolicy,
        effectiveShutdownSignal
      );
      return responseOf(result, origin, allowedOrigins);
    } catch (error) {
      return json({ ok: false, error: errorMessage(error) }, errorStatus(error), origin);
    }
  };
  let closing: Promise<void> | null = null;
  const close = () => {
    // Cancel in-flight long-running leases (backups, flow waits) BEFORE awaiting
    // lifecycle.close(), otherwise lifecycle waits for the very work close() aborts.
    shutdownAbort.abort(new Error('The Bunqueue control agent is closing'));
    backupRunner.cancel?.();
    closing ??= lifecycle.close(() =>
      settleResourceClosures([
        () => runtime.close(),
        () => backupRunner.close(),
        () => queueRuntime.close(),
        () => relayRuntime.close(),
      ])
    );
    return closing;
  };
  const beginShutdown = () => {
    manager.beginShutdown();
    return close();
  };
  let shuttingDown: Promise<void> | null = null;
  const shutdown = () => {
    shuttingDown ??= closeThenShutdown(beginShutdown, manager);
    return shuttingDown;
  };
  const forceShutdown = () => {
    shutdownAbort.abort(new Error('The Bunqueue control agent is force shutting down'));
    backupRunner.cancel?.();
    terminateDatabaseProcesses();
    manager.forceShutdown();
  };
  return Object.assign(handle, { close, beginShutdown, shutdown, forceShutdown });
}

async function closeThenShutdown(
  beginShutdown: () => Promise<void>,
  manager: ProcessManager
): Promise<void> {
  const closeResult = await settle(beginShutdown);
  const shutdownResult = await settle(() => manager.shutdown());
  if (!closeResult.ok && !shutdownResult.ok) {
    throw new AggregateError(
      [closeResult.error, shutdownResult.error],
      'Agent resources and managed server both failed to shut down'
    );
  }
  if (!closeResult.ok) throw closeResult.error;
  if (!shutdownResult.ok) throw shutdownResult.error;
}

async function settleResourceClosures(closures: Array<() => Promise<void>>): Promise<void> {
  const settled = await Promise.allSettled(
    closures.map((closeResource) => Promise.resolve().then(closeResource))
  );
  const failures = settled.flatMap((result) =>
    result.status === 'rejected' ? [result.reason] : []
  );
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new AggregateError(failures, 'Multiple agent resources failed to close');
  }
}

type SettledOperation = { ok: true } | { ok: false; error: unknown };

async function settle(operation: () => Promise<unknown>): Promise<SettledOperation> {
  try {
    await operation();
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
