import type { WorkflowRuntimePort } from '../workflow/runtime';
import type { Governance } from '../governance/governance';
import type { ServerControlTarget } from './controlTarget';

export interface AgentOptions {
  allowedOrigins: string[];
  /** DNS-rebinding defense; compared by hostname only. */
  allowedHosts?: string[];
  /** On loopback, when set, mutations and complete configuration reads require this token. */
  token?: string;
  /** Network exposure: require token on every non-OPTIONS request. */
  requireTokenForAll?: boolean;
  /** Managed child by default; external mode makes lifecycle routes attach-only. */
  controlTarget?: ServerControlTarget;
  /** Exact browser-visible `/api` alias accepted by target-pinned agent routes. */
  managedProxyPath?: string;
  /** Upstream URL the alias must resolve to; it still passes the local-target gate. */
  managedProxyUrl?: string;
  /** Optional shared signal that aborts long-running leases during coordinated shutdown. */
  shutdownSignal?: AbortSignal;
  /** Read-only enforcement and the operator audit trail (`GET /audit`). */
  governance?: Governance;
}

export interface AgentFetchHandler {
  (request: Request): Promise<Response>;
  /** Release the handler's persistent SDK resources. */
  close(): Promise<void>;
  /** Synchronously close admission and latch the process manager, then drain resources. */
  beginShutdown(): Promise<void>;
  /** Close resources through the lifecycle gate, then stop the managed process. */
  shutdown(): Promise<void>;
  /** Send SIGKILL to the managed process after terminal grace is exhausted. */
  forceShutdown(): void;
}

export interface RouteResponse {
  status: number;
  body: unknown;
}

export type JsonResponder = (
  data: unknown,
  status: number,
  origin: string | null
) => Response;

export interface HandlerResources {
  runtime: WorkflowRuntimePort;
  close(): Promise<void>;
}
