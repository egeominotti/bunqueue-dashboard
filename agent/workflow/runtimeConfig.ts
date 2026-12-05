import { basename } from 'node:path';
import { safeErrorMessage } from '../errorMessage';
import { managedConnection } from '../managedConnection';
import type { ServerConfig } from '../manager';

export interface WorkflowRuntimeStatus {
  configured: boolean;
  ready: boolean;
  moduleName?: string;
  workflowNames: string[];
  queueName?: string;
  concurrency?: number;
  backend?: 'sqlite' | 'postgres';
  postgresNamespace?: string;
  error?: string;
  needsInitialization?: boolean;
}

export interface WorkflowPostgresConfig {
  url: string;
  namespace: string;
}

export class WorkflowRuntimeUnavailableError extends Error {}

export interface WorkflowRuntimeOptions {
  queueName: string;
  concurrency: number;
  postgres?: WorkflowPostgresConfig;
}

export interface RuntimeStatusSource extends WorkflowRuntimeOptions {
  moduleName: string;
  workflowNames: string[];
}

export function configuredWorkflowModule(config: ServerConfig): string | undefined {
  return effectiveEnvironment(config, 'BUNQUEUE_WORKFLOW_MODULE')?.trim() || undefined;
}

export function configuredWorkflowPostgres(config: ServerConfig): WorkflowPostgresConfig | undefined {
  const url = effectiveEnvironment(config, 'BUNQUEUE_WORKFLOW_POSTGRES_URL')?.trim() || undefined;
  if (!url) return undefined;
  if (!/^postgres(?:ql)?:\/\//i.test(url)) {
    throw new WorkflowRuntimeUnavailableError(
      'BUNQUEUE_WORKFLOW_POSTGRES_URL must start with postgres:// or postgresql://.'
    );
  }
  const namespace =
    effectiveEnvironment(config, 'BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE')?.trim() || 'default';
  if (namespace.length > 128 || /[\u0000-\u001f\u007f]/.test(namespace)) {
    throw new WorkflowRuntimeUnavailableError(
      'BUNQUEUE_WORKFLOW_POSTGRES_NAMESPACE must contain 1–128 printable characters.'
    );
  }
  return { url, namespace };
}

export function workflowRuntimeOptions(config: ServerConfig): WorkflowRuntimeOptions {
  const queueName = effectiveEnvironment(config, 'BUNQUEUE_WORKFLOW_QUEUE_NAME')?.trim() || '__wf:steps';
  if (queueName.length > 256 || /[\u0000-\u001f\u007f]/.test(queueName)) {
    throw new WorkflowRuntimeUnavailableError(
      'BUNQUEUE_WORKFLOW_QUEUE_NAME must contain 1–256 printable characters.'
    );
  }
  const rawConcurrency = effectiveEnvironment(config, 'BUNQUEUE_WORKFLOW_CONCURRENCY')?.trim() || undefined;
  const concurrency = rawConcurrency ? Number(rawConcurrency) : 5;
  if (
    (rawConcurrency !== undefined && !/^\d+$/.test(rawConcurrency)) ||
    !Number.isSafeInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 1_000
  ) {
    throw new WorkflowRuntimeUnavailableError(
      'BUNQUEUE_WORKFLOW_CONCURRENCY must be an integer between 1 and 1000.'
    );
  }
  const postgres = configuredWorkflowPostgres(config);
  return postgres ? { queueName, concurrency, postgres } : { queueName, concurrency };
}

export function workflowRuntimeSignature(
  config: ServerConfig,
  path: string,
  modified: number,
  options: WorkflowRuntimeOptions
): string {
  return JSON.stringify([
    path,
    modified,
    options.postgres ? null : config.dataPath,
    options.postgres?.url ?? null,
    options.postgres?.namespace ?? null,
    config.tcpPort,
    managedConnection(config),
    options.queueName,
    options.concurrency,
  ]);
}

export function stoppedRuntimeStatus(
  config: ServerConfig,
  modulePath: string
): WorkflowRuntimeStatus {
  try {
    const { queueName, concurrency, postgres } = workflowRuntimeOptions(config);
    return {
      configured: true,
      ready: false,
      moduleName: basename(modulePath),
      workflowNames: [],
      queueName,
      concurrency,
      ...(postgres ? { backend: 'postgres' as const, postgresNamespace: postgres.namespace } : {}),
      error: 'Managed Bunqueue server is stopped.',
    };
  } catch (error) {
    return {
      configured: true,
      ready: false,
      moduleName: basename(modulePath),
      workflowNames: [],
      error: messageOf(error),
    };
  }
}

export function readyRuntimeStatus(active: RuntimeStatusSource): WorkflowRuntimeStatus {
  return {
    configured: true,
    ready: true,
    moduleName: active.moduleName,
    workflowNames: active.workflowNames,
    queueName: active.queueName,
    concurrency: active.concurrency,
    ...(active.postgres
      ? { backend: 'postgres' as const, postgresNamespace: active.postgres.namespace }
      : {}),
  };
}

export function messageOf(error: unknown): string {
  return safeErrorMessage(error);
}

export function quarantinedRuntimeError(active: {
  initializationFailure?: string;
  closeFailure?: string;
}): WorkflowRuntimeUnavailableError {
  const initialization =
    active.initializationFailure !== undefined
      ? ` Initialization failed: ${active.initializationFailure}.`
      : '';
  return new WorkflowRuntimeUnavailableError(
    `Workflow Engine is quarantined.${initialization} Shutdown failed: ${active.closeFailure}. ` +
      'Restart the control agent before running or reloading workflows.'
  );
}

export function assertWorkflowName(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 256) {
    throw new WorkflowRuntimeUnavailableError(
      'workflowNames must contain strings between 1 and 256 characters.'
    );
  }
  return value;
}

function effectiveEnvironment(config: ServerConfig, key: string): string | undefined {
  return Object.hasOwn(config.extraEnv, key) ? config.extraEnv[key] : process.env[key];
}
