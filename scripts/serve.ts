#!/usr/bin/env bun
/**
 * Standalone dashboard: serves embedded assets, proxies /api, and exposes the
 * local control agent through a same-origin /agent bridge.
 */
import pkg from '../package.json';
import { logger, shouldUsePrettyLogs } from '../agent/logger';
import { agentConfigStore } from '../agent/manager/configStore';
import { BunqueueBackupRunner } from '../agent/backup/runner';
import { QueueOperationsRuntime } from '../agent/queue/runtime';
import { RelayInspectorRuntime } from '../agent/relay/runtime';
import {
  AgentLifecycleGate,
  createFetchHandler,
  resolveAllowedOrigins,
  resolveServerControlTarget,
} from '../agent/server';
import { governanceFromEnv, withGovernanceMeta } from '../agent/governance/governance';
import { installAgentShutdown } from '../agent/shutdown';
import { WorkflowRuntime } from '../agent/workflow/runtime';
import { assertSupportedBunVersion } from './bunVersion';
import { parseServeCli, type ServeCliConfig } from './serveCli';
import { createServeHandler } from './serveHandler';
import { type ServeOperations, serveOperationsFromEnv } from './serveOps';
import {
  isLoopbackBind,
  prepareRuntimeIndexHtml,
  remoteBridgeRequiresToken,
  remoteControlEnabled,
  resolveServeAllowedHosts,
  withSecurityHeaders,
} from './servePolicy';
import {
  buildBrowserOpenUrl,
  buildLoopbackOrigins,
  buildServeRuntimeEnv,
  formatBindError,
  formatBindUrl,
  formatInteractiveBanner,
  openBrowserUrl,
  probeBrokerHealth,
  selectAvailablePort,
} from './serveRuntime';

assertSupportedBunVersion();

export { createServeHandler } from './serveHandler';
export {
  agentSubUrl,
  apiTokenOk,
  downstreamHeaders,
  isLoopbackBind,
  isLoopbackHost,
  isRemoteBridgeRequest,
  isSameOriginRequest,
  normalizeHostForProtocol,
  prefixCssAssetUrls,
  prepareRuntimeIndexHtml,
  RESPONSE_SECURITY_HEADERS,
  remoteBridgeRequiresToken,
  remoteControlEnabled,
  resolveBasePath,
  resolveServeAllowedHosts,
  stripBasePath,
  type ServeHandlerOptions,
  type ServeRequestServer,
  withSecurityHeaders,
} from './servePolicy';

async function main(config: ServeCliConfig): Promise<void> {
  const env = buildServeRuntimeEnv(config, process.env);
  const interactive = shouldUsePrettyLogs(undefined, env);
  const { host, api, basePath } = config;
  const loopbackBind = isLoopbackBind(host);
  const portSelection = await selectAvailablePort(config.port, host, {
    allowFallback: interactive && !config.portExplicit && loopbackBind,
  });
  const port = portSelection.port;
  const agentPortSelection = await selectAvailablePort(config.agentPort, '127.0.0.1', {
    allowFallback: interactive && !config.agentPortExplicit,
    avoidPort: port,
  });
  const agentPort = agentPortSelection.port;
  const managedProxyPath = `${basePath}/api`;
  const controlTarget = resolveServerControlTarget(env);
  const allowedOrigins = buildLoopbackOrigins(port, resolveAllowedOrigins());
  const remoteBridgePolicy = remoteBridgeRequiresToken(loopbackBind, env);
  const allowedHosts = resolveServeAllowedHosts(host, allowedOrigins, env);
  const token = env.AGENT_TOKEN?.trim() || undefined;
  const apiToken = env.BUNQUEUE_TOKEN?.trim() || undefined;
  const agentBridge = remoteControlEnabled(remoteBridgePolicy, env);
  const warnings: string[] = [];

  if (!agentBridge) {
    warnings.push('AGENT_TOKEN is unset; /agent returns 403 for remote or proxied requests');
    if (!interactive) {
      logger.warn(
        { bind: host, remoteBridgePolicy },
        'remote or proxied bridge policy without AGENT_TOKEN — /agent is disabled (403)'
      );
    }
  }
  if (remoteBridgePolicy && !apiToken) {
    warnings.push('BUNQUEUE_TOKEN is unset; /api returns 403 for remote or proxied requests');
    if (!interactive) {
      logger.warn(
        { apiProxy: api },
        'remote or proxied bridge policy without BUNQUEUE_TOKEN — /api is disabled (403)'
      );
    }
  } else if (remoteBridgePolicy && !interactive) {
    logger.info(
      { apiProxy: api },
      'remote or proxied /api requires the configured BUNQUEUE_TOKEN bearer'
    );
  }

  // Complete every awaited startup step before installing handlers/listeners.
  const { ASSETS } = await import('./embedded.gen');
  let governance: ReturnType<typeof governanceFromEnv>;
  let operations: ServeOperations;
  try {
    governance = governanceFromEnv(env);
    operations = serveOperationsFromEnv(env, governance, pkg.version);
  } catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    process.exit(2);
  }
  if (governance.readOnly) warnings.push('Read-only mode: every change is blocked with 403');
  const indexHtml = withGovernanceMeta(
    prepareRuntimeIndexHtml(await Bun.file(ASSETS['/index.html']).text(), basePath),
    governance
  );

  // Keep ProcessManager out of policy-only test imports.
  const { ProcessManager } = await import('../agent/manager');
  const mgr = new ProcessManager(undefined, agentConfigStore());
  const workflowRuntime = new WorkflowRuntime();
  const backupRunner = new BunqueueBackupRunner();
  const queueRuntime = new QueueOperationsRuntime();
  const relayRuntime = new RelayInspectorRuntime();
  const lifecycle = new AgentLifecycleGate();
  const proxyShutdown = new AbortController();
  const localAgentHandle = createFetchHandler(
    mgr,
    {
      allowedOrigins,
      allowedHosts,
      token,
      controlTarget,
      managedProxyPath,
      managedProxyUrl: api,
      shutdownSignal: proxyShutdown.signal,
      governance,
    },
    workflowRuntime,
    backupRunner,
    queueRuntime,
    lifecycle,
    relayRuntime
  );
  const remoteAgentHandle = createFetchHandler(
    mgr,
    {
      allowedOrigins,
      allowedHosts,
      token,
      requireTokenForAll: true,
      controlTarget,
      managedProxyPath,
      managedProxyUrl: api,
      shutdownSignal: proxyShutdown.signal,
      governance,
    },
    workflowRuntime,
    backupRunner,
    queueRuntime,
    lifecycle,
    relayRuntime
  );
  const stopAccepting: Array<() => unknown | Promise<unknown>> = [
    () => (operations.state.draining = true),
    () => proxyShutdown.abort(new Error('Dashboard is shutting down')),
    () => remoteAgentHandle.beginShutdown(),
  ];
  // Register before opening listeners so no startup window uses default signal handling.
  installAgentShutdown(localAgentHandle, { stopAccepting });
  const onError = () => withSecurityHeaders(new Response('Internal error', { status: 500 }));

  let boundLabel: 'Agent' | 'Dashboard' = 'Agent';
  let startedAgent: ReturnType<typeof Bun.serve> | undefined;
  try {
    const agentServer = Bun.serve({
      port: agentPort,
      hostname: '127.0.0.1',
      idleTimeout: 130,
      fetch: localAgentHandle,
      error: onError,
    });
    startedAgent = agentServer;
    stopAccepting.push(() => agentServer.stop());

    boundLabel = 'Dashboard';
    const dashboardServer = Bun.serve({
      port,
      hostname: host,
      idleTimeout: 130,
      fetch: createServeHandler({
        api,
        indexHtml,
        assets: ASSETS,
        agentHandle: localAgentHandle,
        remoteAgentHandle,
        allowedOrigins,
        allowedHosts,
        agentBridge,
        agentTokenConfigured: Boolean(token),
        apiToken,
        apiShutdownSignal: proxyShutdown.signal,
        remoteBridgePolicy,
        trustProxy: env.TRUST_PROXY === '1',
        basePath,
        governance,
        operations,
      }),
      error: onError,
    });
    stopAccepting.push(() => dashboardServer.stop());
    stopAccepting.push(() => governance.audit.flush());
  } catch (err) {
    startedAgent?.stop(true);
    const bindHost = boundLabel === 'Agent' ? '127.0.0.1' : host;
    const bindPort = boundLabel === 'Agent' ? agentPort : port;
    const friendly = formatBindError(err, boundLabel, bindHost, bindPort);
    if (friendly) {
      console.error(friendly);
      process.exit(1);
    }
    throw err;
  }

  const dashboardUrl = formatBindUrl(host, port, basePath);
  if (interactive) {
    const brokerState = await probeBrokerHealth(api, 300);
    console.log(
      formatInteractiveBanner({
        version: pkg.version,
        dashboardUrl,
        apiUrl: api,
        brokerState,
        agentUrl: `http://127.0.0.1:${agentPort}`,
        managementMode: controlTarget.mode,
        portFallbackFrom: portSelection.fallbackFrom,
        agentPortFallbackFrom: agentPortSelection.fallbackFrom,
        warnings,
      })
    );
  } else {
    logger.info(
      {
        dashboard: dashboardUrl,
        apiProxy: api,
        agent: `http://127.0.0.1:${agentPort}/control`,
        agentBridge,
        remoteBridgePolicy,
        allowedHosts,
        serverManagement: controlTarget.mode,
        readOnly: governance.readOnly,
        auditLog: governance.audit.filePath ?? 'memory',
        brokers: operations.brokers.map(({ id }) => id),
        directBrokers: operations.directBrokers,
      },
      'bunqueue dashboard (standalone) ready'
    );
  }

  if (config.openBrowser) {
    openBrowserUrl(buildBrowserOpenUrl(host, port, basePath));
  }
}

if (import.meta.main) {
  const action = parseServeCli(process.argv.slice(2), process.env);
  if (action.mode === 'db-read') {
    const { runDatabaseReadProcess } = await import('../agent/db/readProcessMain');
    await runDatabaseReadProcess();
  } else if (action.mode === 'backup-cli') {
    const { runStandaloneBackupCli } = await import('../agent/backup/standaloneCli');
    await runStandaloneBackupCli(action.args);
  } else if (action.mode === 'help' || action.mode === 'version') {
    console.log(action.text);
    process.exit(action.exitCode);
  } else if (action.mode === 'error') {
    console.error(`Error: ${action.message}`);
    process.exit(action.exitCode);
  } else {
    await main(action.config);
  }
}
