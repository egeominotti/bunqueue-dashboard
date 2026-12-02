import type { JobNode } from 'bunqueue/client';

export const MAX_FLOW_SERIALIZE_CONCURRENCY = 8;

export interface SerializedFlowNode {
  id: string;
  name: string;
  queueName: string;
  state: string;
  children: SerializedFlowNode[];
}

type ConcurrencyLimiter = <T>(task: () => Promise<T>) => Promise<T>;

function createConcurrencyLimiter(limit: number): ConcurrencyLimiter {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    }
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      waiting.shift()?.();
    }
  };
}

/** Serialize one flow tree while bounding concurrent broker getState calls. */
export function serializeFlowNode(
  node: JobNode,
  maxConcurrency = MAX_FLOW_SERIALIZE_CONCURRENCY
): Promise<SerializedFlowNode> {
  return serializeWithLimit(node, createConcurrencyLimiter(maxConcurrency));
}

/** Serialize multiple flow roots under one shared concurrency cap. */
export function serializeFlowNodes(
  nodes: JobNode[],
  maxConcurrency = MAX_FLOW_SERIALIZE_CONCURRENCY
): Promise<SerializedFlowNode[]> {
  const limit = createConcurrencyLimiter(maxConcurrency);
  return Promise.all(nodes.map((node) => serializeWithLimit(node, limit)));
}

async function serializeWithLimit(
  node: JobNode,
  limit: ConcurrencyLimiter
): Promise<SerializedFlowNode> {
  const [state, children] = await Promise.all([
    limit(() => node.job.getState()),
    node.children
      ? Promise.all(node.children.map((child) => serializeWithLimit(child, limit)))
      : Promise.resolve([]),
  ]);
  return {
    id: String(node.job.id),
    name: node.job.name,
    queueName: node.job.queueName,
    state,
    children,
  };
}
