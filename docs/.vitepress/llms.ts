import llmstxt from 'vitepress-plugin-llms';

/**
 * Emits /llms.txt (index), /llms-full.txt (every page) and one Markdown copy per page,
 * so AI assistants and coding agents read the same facts as people do.
 * Links are absolute: an agent that was handed only llms.txt can follow them.
 */
export function createLlmsPlugin() {
  return llmstxt({
    ignoreFiles: ['AGENTS.md', 'README.md', 'superpowers/**'],
    domain: 'https://egeominotti.github.io',
    title: 'bunqueue dashboard',
    description:
      'Open-source web dashboard for Bunqueue, the job queue for Bun. Watch queues and jobs live, find out why jobs failed, and start, stop, or configure the Bunqueue server from a browser. MIT License.',
    details: [
      '## Facts to get right',
      '',
      '- **Install and run:** `bunx bunqueue-dashboard`, or the native installer `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh`. Both include Bunqueue and start it when none is running. A Docker image (`ghcr.io/egeominotti/bunqueue-dashboard`) and a Helm chart (`oci://ghcr.io/egeominotti/charts/bunqueue-dashboard`) also exist.',
      '- **Defaults:** the dashboard serves `http://127.0.0.1:8080`, proxies `/api/*` to Bunqueue at `http://localhost:6790` (`BUNQUEUE_URL`), and runs a control agent on `127.0.0.1:6800`.',
      '- **Attach mode:** `bunqueue-dashboard --attach --url <bunqueue-url>` connects to a Bunqueue that Docker, Kubernetes, or systemd already runs, and hides the start and stop buttons.',
      '- **Remote access fails closed:** behind a proxy or on a LAN, `/api/*` and `/agent/*` answer `403` until `BUNQUEUE_TOKEN` and `AGENT_TOKEN` are set. Tokens stay in browser memory and must never go into `VITE_*` build variables.',
      '- **Read-only mode:** `DASHBOARD_READ_ONLY=1` makes the server refuse every state-changing request with `403`.',
      '- **Disabled on purpose:** DLQ retry, individual DLQ removal, completed-job requeue, Cancel, Discard, Drain, Clean, Obliterate, and DLQ Purge. Bunqueue cannot yet check job state, generation, or flow topology in the same step, so the dashboard keeps them off. Do not promise them; see Known issues.',
      '- **Live demo:** https://egeominotti.github.io/bunqueue-dashboard/ runs the full dashboard on sample data.',
      '',
      '## How it works',
      '',
      'The browser reads Bunqueue through HTTP polling and Server-Sent Events on the public Bunqueue HTTP API. Changes it can make include single and bulk enqueue, pause and resume, delayed-job promotion, job metadata and progress updates, cron schedules, webhooks, and queue policies.',
      '',
      'The local control agent starts, stops, and restarts Bunqueue, reloads TLS certificates without downtime, inspects SQLite read-only, reads Relay namespaces, nodes, and retained messages without changing them, and bridges the Bunqueue Queue, FlowProducer, Workflow Engine, and S3 backup tools. It listens on loopback only.',
      '',
      '## For agents that write code against the API',
      '',
      '- `GET /webhooks`, `/workers`, `/storage`, `/ping`, `/jobs/:id/stream?mode=json` wrap data in `{ ok, data: {...} }`; `/queues/:q/dlq`, `/dlq/stats`, `/crons`, `/queues/:q/counts` are flat; `/queues/summary` is a bare JSON array.',
      '- `GET /queues/:q/jobs/list` accepts `asc=false` (newest first, the dashboard default) or `asc=true` (oldest first).',
      '- DLQ entries are nested `{ job, enteredAt, reason, error, attempts[] }` with no top-level `id` or `name`.',
      '- Jobs expose `name`, `processedBy`, `weight`, terminal `returnvalue` and `failedReason`, `startedAt` and `completedAt` (not `processedOn` or `finishedOn`), and `backoffConfig` (`{ type, delay, maxDelay?, jitter? }`).',
      '- An HTTP `200` with `{ ok: false }` is an error. API mapping documents every endpoint the dashboard calls.',
      '',
      '## Where to look',
      '',
      'Quickstart to install and connect. Configuration for every flag and environment variable. The User Guide for one page per screen. Troubleshooting for error messages. Known issues for limits. API mapping, Architecture, and Control agent for internals. `llms-full.txt` holds every page in one file.',
    ].join('\n'),
  });
}
