# bunqueue dashboard documentation source

Read the published docs site at **[egeominotti.github.io/bunqueue-dashboard/docs](https://egeominotti.github.io/bunqueue-dashboard/docs/)**, or browse the Markdown files directly here.

Every page matches the current codebase, **Bunqueue**, and **Bun**. Upstream limits are documented explicitly instead of hidden.

## Getting started

| File | Description |
| --- | --- |
| [quickstart.md](quickstart.md) | One-command startup (`bunx bunqueue-dashboard`), source setup, and attach-only mode |
| [user-guide.md](user-guide.md) | Index of all 29 section guides in [`guide/`](guide/) |
| [deploy/index.md](deploy/index.md) | Static SPA vs all-in-one server: Docker, Kubernetes, PM2, systemd, and cloud hosts |

## Reference and internals

| File | Description |
| --- | --- |
| [architecture.md](architecture.md) | System layout, hexagonal feature slices, polling/SSE data flow, and two-client model |
| [pages.md](pages.md) | Route, component, and API client table from `src/App.tsx` |
| [components.md](components.md) | Layout shell, UI kit, Zustand stores, and shared `src/lib/` hooks |
| [agent.md](agent.md) | Loopback control agent: lifecycle, `SIGHUP` TLS reload, SDK bridges, SQLite reader, and security |
| [api-mapping.md](api-mapping.md) | Verified Bunqueue HTTP and agent endpoints, payload shapes, and `actionGates` |
| [known-issues.md](known-issues.md) | Active fail-closed limits, design constraints, and resolved history |
| [development.md](development.md) | Local dev setup, Bun tooling, quality gates, and additive conventions |
| [testing.md](testing.md) | Unit tests, runtime suites, PostgreSQL fleet, and Playwright E2E |

## Summary

The dashboard is a **React + Vite** SPA backed by two clients: `src/lib/bq.ts` (strict, shape-verified client used by every Pro page and feature slice) and `src/lib/api.ts` (kept for legacy `*-classic` pages). It reads **Bunqueue** via generation-guarded HTTP polling (`usePolledData`) and fetch-based Server-Sent Events (`useActivityStream`), gates job mutations centrally in `src/lib/jobActions.ts`, and delegates process supervision, `SIGHUP` TLS reloads, Flow/Workflow/Queue SDK operations, S3 backups, and read-only SQLite queries to the loopback **control agent** (`agent/`).
