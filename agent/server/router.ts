import {
  executePreparedBackupRequest,
  prepareBackupRequest,
} from '../backup/routes';
import type { BackupRunnerPort } from '../backup/runner';
import { routeFlowRequest } from '../flow/routes';
import type { ManagedTargetPolicy } from '../managedTarget';
import { managedStorageMode, type ProcessManager } from '../manager';
import { routeQueueOperationsRequest } from '../queue/routes';
import type { QueueOperationsPort } from '../queue/types';
import { routeRelayRequest } from '../relay/routes';
import type { RelayInspectorPort } from '../relay/types';
import type { WorkflowRuntimePort } from '../workflow/runtime';
import { configuredWorkflowPostgres } from '../workflow/runtimeConfig';
import { routeWorkflowRuntimeRequest } from '../workflow/runtimeRoutes';
import { assertManagedControl, closeWorkflowRuntime, routeControlRequest } from './controlRoutes';
import type { ServerControlTarget } from './controlTarget';
import { routeDatabaseRequest } from './databaseRoutes';
import type { AgentLifecyclePort } from './lifecycle';
import { managedDatabaseAdmission, managedRuntimeAdmission } from './managedRuntime';
import type { RouteResponse } from './types';
import { routeWorkflowReadRequest } from './workflowReadRoutes';

export async function routeAgentRequest(
  request: Request,
  pathname: string,
  method: string,
  manager: ProcessManager,
  runtime: WorkflowRuntimePort,
  backupRunner: BackupRunnerPort,
  queueRuntime: QueueOperationsPort,
  relayRuntime: RelayInspectorPort,
  lifecycle: AgentLifecyclePort,
  origin: string | null,
  allowedOrigins: string[],
  controlTarget: ServerControlTarget,
  managedTargetPolicy?: ManagedTargetPolicy,
  shutdownSignal?: AbortSignal
): Promise<RouteResponse | Response | null> {
  if (pathname.startsWith('/control/')) {
    const control = await routeControlRequest(
      request,
      pathname,
      method,
      manager,
      runtime,
      lifecycle,
      controlTarget
    );
    if (control) return control;
  }

  const snapshot = manager.getStatus();
  const managedConfig = snapshot.runningConfig ?? snapshot.config;
  const admission = managedRuntimeAdmission(manager, lifecycle, snapshot);
  const databaseAdmission = managedDatabaseAdmission(manager, lifecycle);
  if (pathname.startsWith('/flows/')) {
    const flow = await routeFlowRequest(
      request,
      pathname,
      method,
      managedConfig,
      snapshot.status === 'running',
      { admission, targetPolicy: managedTargetPolicy, shutdownSignal }
    );
    if (flow) return flow;
  }

  // Runtime control must precede the generic /workflows/:executionId reader,
  // otherwise GET /workflows/runtime is interpreted as an execution lookup.
  if (isWorkflowRuntimeRoute(pathname, method)) {
    const workflowRuntime = await routeWorkflowRuntimeRequest(
      request,
      pathname,
      method,
      managedConfig,
      runtime,
      snapshot.status === 'running',
      admission,
      managedTargetPolicy
    );
    if (workflowRuntime) return workflowRuntime;
  }

  if (isWorkflowReadRoute(pathname, method)) {
    const workflowRead = await routeWorkflowReadRequest(
      request,
      pathname,
      method,
      managedConfig.dataPath,
      databaseAdmission,
      configuredWorkflowPostgres(managedConfig)
    );
    if (workflowRead) return workflowRead;
  }

  if (pathname.startsWith('/queue-operations/')) {
    const queueOperation = await routeQueueOperationsRequest(
      request,
      pathname,
      method,
      managedConfig,
      queueRuntime,
      snapshot.status === 'running',
      admission,
      managedTargetPolicy
    );
    if (queueOperation) return queueOperation;
  }

  if (pathname === '/relay' || pathname.startsWith('/relay/')) {
    const relay = await routeRelayRequest(
      request,
      pathname,
      method,
      managedConfig,
      relayRuntime,
      snapshot.status === 'running',
      admission,
      managedTargetPolicy
    );
    if (relay) return relay;
  }

  if (pathname.startsWith('/backup/')) {
    assertManagedControl(controlTarget);
    const storageMode = managedStorageMode(managedConfig);
    if (storageMode !== 'sqlite') return sqliteOnly('S3 backup', storageMode);
    if (pathname === '/backup/restore' && method === 'POST') {
      const prepared = await prepareBackupRequest(
        request,
        pathname,
        method,
        managedConfig,
        managedTargetPolicy
      );
      if (!prepared || prepared.operation !== 'restore') return null;
      return lifecycle.run(async () => {
        const current = manager.getStatus();
        const restoreConfig = current.runningConfig ?? current.config;
        const currentStorageMode = managedStorageMode(restoreConfig);
        if (currentStorageMode !== 'sqlite') {
          return sqliteOnly('S3 backup', currentStorageMode);
        }
        return manager.withStoppedMaintenance('restoring a backup', async () => {
          // Measure what the operator confirmed before our own cleanup: releasing
          // the Workflow Engine's connection checkpoints the WAL, which changes the
          // files without any other writer and would void a valid confirmation.
          const confirmedDatabase = await manager.dbStats(restoreConfig.dataPath);
          await closeWorkflowRuntime(runtime);
          return executePreparedBackupRequest(
            prepared,
            restoreConfig,
            current.status === 'running',
            confirmedDatabase,
            backupRunner,
            undefined,
            managedTargetPolicy
          );
        });
      });
    }
    const prepared = await prepareBackupRequest(
      request,
      pathname,
      method,
      managedConfig,
      managedTargetPolicy
    );
    if (prepared) {
      const execute = async () => {
        const current = manager.getStatus();
        const desired = manager.getConfig();
        const effective = current.runningConfig ?? current.config;
        const backupConfig = { ...effective, extraEnv: desired.extraEnv };
        const currentStorageMode = managedStorageMode(effective);
        if (currentStorageMode !== 'sqlite') {
          return sqliteOnly('S3 backup', currentStorageMode);
        }
        return executePreparedBackupRequest(
          prepared,
          backupConfig,
          current.status === 'running',
          { path: backupConfig.dataPath, exists: false, size: 0, walSize: 0, shmSize: 0, totalSize: 0, mtimeMs: null, lastWriteMs: null },
          backupRunner,
          (extraEnv) => {
            manager.setConfig({ extraEnv });
          },
          managedTargetPolicy
        );
      };
      return prepared.operation === 'configure'
        ? lifecycle.run(execute)
        : lifecycle.lease(execute);
    }
  }

  if (pathname === '/db' || pathname.startsWith('/db/')) {
    const storageMode = managedStorageMode(managedConfig);
    if (storageMode !== 'sqlite') {
      return sqliteOnly('Database inspection', storageMode);
    }
  }
  return routeDatabaseRequest(
    request,
    pathname,
    method,
    managedConfig.dataPath,
    origin,
    allowedOrigins,
    databaseAdmission
  );
}

function sqliteOnly(feature: string, storageMode: 'memory' | 'postgres'): RouteResponse {
  return {
    status: 409,
    body: { ok: false, error: `${feature} requires Bunqueue SQLite storage; ${storageMode} is active` },
  };
}

function isWorkflowRuntimeRoute(pathname: string, method: string): boolean {
  if (method === 'GET') {
    return pathname === '/workflows/runtime' || pathname === '/workflows/runtime/health';
  }
  if (method !== 'POST') return false;
  return (
    [
      '/workflows/runtime/initialize',
      '/workflows/runtime/reload',
      '/workflows/start',
      '/workflows/recover',
      '/workflows/archive',
      '/workflows/cleanup',
    ].includes(pathname) ||
    /^\/workflows\/[^/]+\/(signal|cancel|resume-compensation|abandon-compensation)$/.test(pathname)
  );
}

function isWorkflowReadRoute(pathname: string, method: string): boolean {
  return method === 'GET' && (pathname === '/workflows' || pathname.startsWith('/workflows/'));
}
