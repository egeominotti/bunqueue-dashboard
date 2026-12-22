<div align="center">

<img src="./docs/logo.svg" alt="bunqueue dashboard" width="68" height="68" />

# bunqueue dashboard

**The web dashboard for [Bunqueue](https://github.com/egeominotti/bunqueue). Watch queues and jobs live, fix failures, and run the server from your browser.**

<p>
  <a href="https://egeominotti.github.io/bunqueue-dashboard/"><strong>Live Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://egeominotti.github.io/bunqueue-dashboard/docs/"><strong>Docs</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/egeominotti/bunqueue-dashboard/releases"><strong>Downloads</strong></a>
</p>

<p>
  <a href="https://github.com/egeominotti/bunqueue-dashboard/actions/workflows/ci.yml"><img src="https://github.com/egeominotti/bunqueue-dashboard/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/bunqueue-dashboard"><img src="https://img.shields.io/npm/v/bunqueue-dashboard?color=ec4899&label=npm" alt="npm version" /></a>
  <a href="https://github.com/egeominotti/bunqueue-dashboard/releases/latest"><img src="https://img.shields.io/github/v/release/egeominotti/bunqueue-dashboard?color=db2777&label=release" alt="GitHub Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-34d399" alt="MIT License" /></a>
</p>

<a href="https://egeominotti.github.io/bunqueue-dashboard/">
  <img src="./docs/screenshots/overview.png" alt="bunqueue dashboard overview showing live throughput, cluster status, and queue health" width="100%" />
</a>

<sub>Click the screenshot to try the live demo. It runs in your browser, nothing to install.</sub>

</div>

## Quick start

**macOS and Linux**

```bash
curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh
```

**Windows PowerShell**

```powershell
irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex
```

**With [Bun](https://bun.sh)**, nothing to install

```bash
bunx bunqueue-dashboard --open
```

The dashboard opens on `http://127.0.0.1:8080` with Bunqueue already running. Bunqueue is included: point your workers at `127.0.0.1:6789`. Your data stays in `~/.bunqueue-dashboard`.

Next time run `bunqueue-dashboard --open`. To get a new version, run `bunqueue-dashboard update`.

## Already have a Bunqueue?

On the same machine and the default port, the dashboard finds it by itself. Otherwise give its address:

```bash
bunqueue-dashboard --url http://queue.internal:6790 --attach --open
```

If it asks for a token, paste it in **Settings**. Prefer containers? See [Docker](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/docker) and [Kubernetes](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/kubernetes).

## What you can do

- **Watch** [queues](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/queues), [jobs](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/job-inspector), throughput, and latency live, with [alerts](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/alerts) and Prometheus exports.
- **Fix** failures: read payloads, logs, and errors, then clone, pause, limit, or reschedule.
- **Build** [flows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/flows), [workflows](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/workflows), crons, and bulk jobs from the browser.
- **Run** the [server](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/server), its [backups](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/s3), and [several brokers](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/fleet) from one place.

Press <kbd>Cmd</kbd>+<kbd>K</kbd> or <kbd>Ctrl</kbd>+<kbd>K</kbd> to jump to any screen, queue, or job.

## Safe by default

The dashboard and the included Bunqueue answer only to your computer. Tokens stay in memory, and actions Bunqueue cannot yet run safely are [turned off](https://egeominotti.github.io/bunqueue-dashboard/docs/known-issues). To share the dashboard with a team, see [remote access](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/pm2#remote-access) and [read-only mode](https://egeominotti.github.io/bunqueue-dashboard/docs/guide/audit).

## Learn more

[Quickstart](https://egeominotti.github.io/bunqueue-dashboard/docs/quickstart) · [User guide](https://egeominotti.github.io/bunqueue-dashboard/docs/user-guide) · [Configuration](https://egeominotti.github.io/bunqueue-dashboard/docs/configuration) · [Deployment](https://egeominotti.github.io/bunqueue-dashboard/docs/deploy/) · [Troubleshooting](https://egeominotti.github.io/bunqueue-dashboard/docs/troubleshooting) · [Contributing](./CONTRIBUTING.md)

[MIT](./LICENSE) © Egeo Minotti
