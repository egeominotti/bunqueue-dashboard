import llmstxt from 'vitepress-plugin-llms';

// Emits /llms.txt and /llms-full.txt with an accurate up-front project model.
export function createLlmsPlugin() {
  return llmstxt({
    ignoreFiles: ['AGENTS.md', 'superpowers/**'],
    title: 'bunqueue dashboard',
    description:
      'Open-source web control plane for Bunqueue over its public HTTP API (:6790) plus a loopback-bound control agent (:6800) for server lifecycle, Flow/Workflow SDK operations, backups, and read-only SQLite inspection. Built with React, React Router, Zustand, Vite, Tailwind CSS, and Bun.',
    details: [
      '## Mental model',
      '',
      'The dashboard **reads** Bunqueue through generation-guarded HTTP polling and fetch-based Server-Sent Events (supporting bearer tokens). HTTP commands include single and bulk enqueue (full `RepeatOptions`, `backoff.maxDelay`, `stallTimeout`, `stackTraceLimit`, `dedup`), pause/resume, delayed-job promotion, eligible metadata/progress updates, bounded wait-for-completion, cron schedules, webhooks, and queue policies.',
      '',
      'Where Bunqueue lacks atomic generation/state/topology preconditions, mutations deliberately fail closed: every DLQ retry path, individual DLQ removal, completed-job requeue, Cancel, Discard, Drain, Clean (except session-owned Benchmark cleanup), Obliterate, and DLQ Purge remain unavailable. See `src/lib/jobActions.ts` and `src/lib/flowMutationSafety.ts`.',
      '',
      'The local **control agent** (`agent/`) supervises start/stop/restart and zero-downtime `SIGHUP` TLS reloads, read-only SQLite inspection in timeout-enforced worker processes, and pinned public Bunqueue Queue, FlowProducer, Workflow Engine, and S3 backup CLI bridges (with native TCP TLS support). Direct listeners bind loopback only. Any LAN or reverse-proxied deployment requires `AGENT_TOKEN` on every `/agent/*` route, an explicit Host/Origin policy, and `BUNQUEUE_TOKEN` on `/api/*`.',
      '',
      '## Two API clients, by design',
      '',
      '- `src/lib/bq.ts`: complete, shape-verified, strict-error-checked client behind every Pro page (`src/pages/control/*`) and feature slice. Throws on HTTP-200 `{ ok: false }` (except `health()` with `strict: false`).',
      '- `src/lib/api.ts`: original client used only by retained first-generation classic pages (`*-classic` routes). New work always uses `bq`.',
      '',
      '## Verified API-shape gotchas',
      '',
      '- `GET /webhooks`, `/workers`, `/storage`, `/ping` wrap data in `{ ok, data: {...} }`; `/queues/:q/dlq`, `/dlq/stats`, `/crons`, `/queues/:q/counts` are flat; `/queues/summary` is a bare JSON array.',
      '- DLQ entries are nested `{ job, enteredAt, reason, error, attempts[] }` with no top-level `id`/`name`.',
      '- Jobs expose first-class `name`, terminal `returnvalue` / `failedReason`, `startedAt` / `completedAt` (not `processedOn` / `finishedOn`), and `backoffConfig`.',
      '',
      'See Quickstart to install and connect, Configuration for every flag and environment variable, the User Guide for per-screen guides, API Mapping for verified endpoint contracts, Control Agent for the security model, Troubleshooting for error messages, and Known Issues for honest limits.',
    ].join('\n'),
  });
}
