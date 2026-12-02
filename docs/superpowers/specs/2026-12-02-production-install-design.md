# Production-Grade Installation Design (`bunqueue-dashboard`)

**Date:** 2026-12-02
**Status:** Draft (pending user approval)

## 1. Intent and Why

Installing and starting `bunqueue-dashboard` must be **hyper-fast, single-command simple, and production-grade** across every primary environment: local macOS/Linux/Windows machines without Bun, developer machines with Bun (`bunx`), and Docker / Docker Compose stacks.

Today four concrete friction points block first-run adoption:
1. **Exact Bun patch crash (`scripts/bunVersion.ts`):** `bunx bunqueue-dashboard` throws and exits on any Bun version other than literally `1.4.5` (including newer Bun releases such as `1.4.6` or `1.5.0`).
2. **Minimal CLI (`scripts/serve.ts`):** no flags (`--port`, `--url`, `--host`, `--attach`, `--open`, `--base-path`, `--agent-port`, `--help`, `--version`), raw JSON output on interactive terminals, and raw stack traces on `EADDRINUSE` when `:8080` is occupied.
3. **Static-only Docker container (`Dockerfile`, `docker/Caddyfile`):** `-e BUNQUEUE_URL=...` has no effect at runtime; users must hand-author and mount a 27-line custom `Caddyfile` just to proxy `/api/*`, and there is no turnkey `docker-compose.yml` in the repo root.
4. **Manual standalone binary install (`.github/workflows/release.yml`):** 5 platform executables and `SHA256SUMS` are already published on every GitHub Release, yet there is no verified one-line installer (`curl | sh` / PowerShell `irm | iex`).

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **One-command verified native install (zero runtime dependencies, ~2s):** POSIX `install.sh` (macOS/Linux arm64/x64) and PowerShell `install.ps1` (Windows x64) served from GitHub Pages and the repo root, with mandatory `SHA256SUMS` verification, rate-limit-free release tag resolution, atomic replacement, version pinning, and uninstall support.
- **Frictionless `bunx` and production CLI:** Separate strict CI/dev Bun pinning (`.bun-version`) from end-user runtime compatibility (`>= 1.4.0`), add strict CLI flags with clean validation, readable interactive TTY startup output (while preserving structured NDJSON logs for daemons/CI), and interactive loopback port fallback when default ports are busy.
- **Turnkey Docker and Compose:** Enable runtime `-e BUNQUEUE_URL=...` reverse proxying in the Caddy image with zero runtime file writes (read-only rootfs safe, strict URL validation, SSE flush support, build-time `caddy validate`), plus a root `docker-compose.yml` wiring `ghcr.io/egeominotti/bunqueue:latest` and `ghcr.io/egeominotti/bunqueue-dashboard:latest` on loopback host ports.
- **Evergreen docs and automated verification:** Lead `README.md` and deployment docs with the fastest one-command paths, and cover every new installer, CLI, runtime, and entrypoint behavior with automated tests.

### Non-Goals
- Running the full Control Agent inside the Caddy Docker image (see Approaches).
- Creating a separate external Homebrew tap repository in this change.
- Silently mutating POSIX shell rc files (`.bashrc`, `.zshrc`, `.profile`) during installation.
- Relaxing any fail-closed security policy (remote token gates, Host/Origin allowlists, memory-only tokens, disabled unsafe mutations).

### Anti-Goals
- Executing or installing a downloaded binary when SHA-256 verification fails or no SHA-256 tool is present.
- Using unauthenticated `api.github.com/repos/.../releases/latest` as the primary version resolver (breaks under shared NAT / CI 60 req/hr rate limits).
- Breaking any existing environment variables, `--bq-db-read`, PM2/systemd NDJSON log pipelines, custom mounted `/etc/caddy/Caddyfile`, or Docker port 80 contracts.
- Leaving partial or corrupted binaries behind on interrupted installs or in-place upgrades.

## 3. Repository Constraints

- Every `.ts` and `.tsx` file must be `<= 300` lines after `bun fmt` (`bun run architecture`).
- Zero Oxlint warnings/errors, zero TypeScript errors, zero `bun run harness` violations.
- Zero em dashes, en dashes, or hardcoded product/runtime patch versions in `README.md`, published `docs/`, or UI copy.
- Existing static source tests on `scripts/serve.ts` must continue passing:
  - `test/audit-batch-c-serve.test.ts`: `idleTimeout: 130` present twice, `remoteAgentHandle.beginShutdown()`, `shutdownSignal: proxyShutdown.signal`.
  - `test/scripts-fixes-06.test.ts`: `installAgentShutdown(localAgentHandle` appears before literal `const agentServer = Bun.serve`, and no `await ` appears between `const agentServer = Bun.serve` and `stopAccepting.push(() => dashboardServer.stop())`.
- Any new `scripts/*.ts` module imported by `scripts/serve.ts` must be added to `package.json` `"files"` and verified in `scripts/validate-package-runtime.ts`.
- Zero new npm dependencies; `bun.lock` stays committed.

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| --- | --- | --- | --- |
| **1. Production-grade multi-channel** | Native verified 1-line installers (`install.sh` + `install.ps1`) + unlocked `bunx` (`>=1.4.0`) & full CLI + Docker runtime `BUNQUEUE_URL` proxy (dual immutable Caddyfiles) & `docker-compose.yml` + docs | Touches installers, CLI, Docker, and docs; stays lightweight, backwards-compatible, and keeps fail-closed security intact across all 3 install channels | **Selected** |
| **2. Local-only (installers + CLI)** | Native installers and CLI improvements only; Docker unchanged | Smaller diff, but Docker users still must write and bind-mount a custom `Caddyfile` just to connect `BUNQUEUE_URL` | Rejected |
| **3. Full-stack Docker (binary + Control Agent)** | Run the compiled all-in-one binary inside Docker instead of static Caddy | Exposes Control Agent inside Docker, but heavier image and wildcard `0.0.0.0` binding triggers fail-closed `403` until `AGENT_TOKEN`, `BUNQUEUE_TOKEN`, and `AGENT_ALLOWED_HOSTS` are configured, hurting first-run simplicity | Rejected |

## 5. Architecture and Component Design

### 5.1 Native Verified Installers (`install.sh`, `install.ps1`, Pages Publish)

- **Repo locations:** `install.sh` (executable POSIX `sh`) and `install.ps1` (PowerShell 5.1+ / 7+) at repository root.
- **GitHub Pages publishing:** `.github/workflows/pages.yml` copies `install.sh` and `install.ps1` into `dist/` during the Pages build job (never into Vite `public/`, so they are never embedded into the compiled dashboard binary).
  - Canonical commands:
    - macOS / Linux: `curl -fsSL https://egeominotti.github.io/bunqueue-dashboard/install.sh | sh`
    - Windows PowerShell: `irm https://egeominotti.github.io/bunqueue-dashboard/install.ps1 | iex`
  - Raw GitHub URL (`https://raw.githubusercontent.com/egeominotti/bunqueue-dashboard/main/install.sh`) also works identically.

#### `install.sh` specification
- Strict POSIX `/bin/sh` (`set -eu`) with `trap cleanup EXIT HUP INT TERM` that removes the temporary working directory unconditionally.
- Options (CLI flags override environment variables):
  - `--version <vX.Y.Z>` / `BUNQUEUE_DASHBOARD_VERSION` (default: latest release)
  - `--dir <path>` / `BUNQUEUE_DASHBOARD_INSTALL_DIR` (default: `/usr/local/bin` when `id -u` is `0`, otherwise `${XDG_BIN_HOME:-$HOME/.local/bin}`)
  - `--uninstall` (removes `$INSTALL_DIR/bunqueue-dashboard` cleanly and exits 0)
  - `-h`, `--help`
  - Test hook: `BUNQUEUE_DASHBOARD_RELEASE_BASE_URL` (default `https://github.com/egeominotti/bunqueue-dashboard/releases`). Enforces `curl --proto '=https' --tlsv1.2` for all remote URLs; allows plain HTTP only when the override explicitly targets `http://127.0.0.1` or `http://localhost` for local automated tests.
- **Platform detection:**
  - OS: `Linux` -> `linux`, `Darwin` -> `darwin`; other platforms fail closed with a clear message.
  - Arch: `x86_64|amd64` -> `x64`, `aarch64|arm64` -> `arm64`. On `Darwin` reporting `x86_64`, check `sysctl -n sysctl.proc_translated 2>/dev/null`; if `1`, select `arm64` to install the native Apple Silicon binary instead of Rosetta.
  - Asset filename matches `.github/workflows/release.yml`: `bunqueue-dashboard-${TAG}-${OS}-${ARCH}`.
- **Rate-limit-free tag resolution:**
  - When version is not pinned, fetch `${RELEASE_BASE_URL}/latest` with `curl` inspecting the redirect destination (`/releases/tag/<tag>`), avoiding unauthenticated GitHub API rate limits.
  - Validate resolved or user-supplied tag strictly against `^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z._-]+)?$` before constructing download URLs.
- **Download and mandatory SHA-256 verification:**
  - Download both `${ASSET}` and `SHA256SUMS` from `${RELEASE_BASE_URL}/download/${TAG}/...` with retries (`--retry 3 --retry-delay 1 --connect-timeout 15`).
  - Extract the exact expected 64-hex hash for `${ASSET}` from `SHA256SUMS`. Fail closed if missing.
  - Compute SHA-256 via `sha256sum`, `shasum -a 256`, or `openssl dgst -sha256`. Fail closed if no checksum utility exists or the computed hash does not match the expected hash.
- **Atomic installation:**
  - Create `$INSTALL_DIR` (`mkdir -p`), copy verified binary to `"$INSTALL_DIR/.bunqueue-dashboard.tmp.$$"`, `chmod 0755`, then `mv -f` onto `"$INSTALL_DIR/bunqueue-dashboard"` (atomic same-filesystem replacement, safe even while an older binary is running on Linux).
  - Do not execute the installed binary during install (so pinning older releases without `--version` never starts the server or hangs the installer).
  - Never edit `.bashrc`/`.zshrc`/`.profile`. If `$INSTALL_DIR` is absent from `$PATH`, print the exact single `export PATH=...` line to copy.

#### `install.ps1` specification
- `Set-StrictMode -Version Latest`, `$ErrorActionPreference = 'Stop'`, TLS 1.2 enforced.
- Parameters / env vars: `-Version` (`$env:BUNQUEUE_DASHBOARD_VERSION`), `-InstallDir` (`$env:BUNQUEUE_DASHBOARD_INSTALL_DIR`, default `Join-Path $HOME '.local\bin'`), `-NoModifyPath`, `-Uninstall`.
- Resolves latest tag via HTTP redirect on `releases/latest` (zero GitHub API calls), validates tag format strictly, downloads `bunqueue-dashboard-${Tag}-windows-x64.exe` and `SHA256SUMS` to a temp directory cleaned in `finally`.
- Verifies `Get-FileHash -Algorithm SHA256` against `SHA256SUMS` and fails closed on mismatch.
- Atomically stages and replaces `bunqueue-dashboard.exe` in `$InstallDir`.
- Adds `$InstallDir` to the current user's `Path` environment variable if missing (skipped when `-NoModifyPath` is passed), which is standard Windows installer ergonomics.

### 5.2 Bun Runtime Compatibility and Production CLI

#### Bun version policy (`scripts/bunVersion.ts`, `scripts/check-bun-version.ts`, `package.json`)
- Keep `REQUIRED_BUN_VERSION = '1.4.5'` and `assertRequiredBunVersion()` for exact repository, CI, Docker build-stage, and `bun-types` reproducibility checked by `scripts/check-bun-version.ts`.
- Add `MIN_BUN_VERSION = '1.4.0'`, `isSupportedBunVersion(version)`, and `assertSupportedBunVersion(version = Bun.version)` using strict integer semver comparison (accepting any stable/patch release `>= 1.4.0`, rejecting `< 1.4.0` or non-semver strings).
- All runtime entrypoints (`scripts/serve.ts`, `scripts/dev.ts`, `agent/index.ts`) call `assertSupportedBunVersion()` instead of `assertRequiredBunVersion()`, so both `bunx` and from-source runs work on any Bun `>= 1.4.0`.
- `package.json`: set `"engines": { "bun": ">=1.4.0" }` (matching upstream `bunqueue`), remove the hardcoded Bun patch version from `"description"`, keep `"packageManager": "bun@1.4.5"` and `"devDependencies.bun-types": "1.4.5"`.
- `scripts/check-bun-version.ts`: assert `pkg.engines?.bun === '>=' + MIN_BUN_VERSION` while keeping all exact CI/Docker/`.bun-version`/`packageManager`/`bun-types` checks intact.

#### CLI parser (`scripts/serveCli.ts`)
- Pure module (`<= 220` lines), zero side effects, imported by `scripts/serve.ts`.
- Reads package version via static import of `../package.json` so `--version` works identically in `bunx` and inside `bun build --compile` binaries without disk lookups.
- Supported flags (CLI overrides env var overrides default):
  - `-p, --port <1-65535>` (`PORT`, default `8080`; tracks `portExplicit`)
  - `--host <addr>` (`BIND_ADDR`, default `127.0.0.1`)
  - `-u, --url <http(s)://...>` (`BUNQUEUE_URL`, default `http://localhost:6790`; validates `http:` or `https:` URL, strips trailing `/`)
  - `--agent-port <1-65535>` (`AGENT_PORT`, default `6800`; tracks `agentPortExplicit`)
  - `--base-path <path>` (`BASE_PATH`, validated through `resolveBasePath`)
  - `--attach` (sets `BUNQUEUE_MANAGED=0` in effective runtime env)
  - `-o, --open` (opens the local dashboard URL in the default browser after listening)
  - `-h, --help` (prints concise flags + env var reference, exits `0`)
  - `-v, --version` (prints `bunqueue-dashboard <version>`, exits `0`)
  - `--bq-db-read` (preserved internal SQLite reader subprocess flag)
- Supports `--flag value` and `--flag=value`. Unknown flags, missing values, invalid port numbers, invalid URLs, or unexpected positional arguments return exit code `2` with a concise message pointing to `--help`.

#### Runtime startup and UX (`scripts/serveRuntime.ts`, `scripts/serve.ts`, `agent/logger.ts`)
- **Global `LOG_FORMAT=json` support (`agent/logger.ts`):**
  - Update `agent/logger.ts` so `isTTY = !!process.stdout.isTTY && process.env.LOG_FORMAT !== 'json'`, ensuring setting `LOG_FORMAT=json` emits pure NDJSON for every log line even under a PTY (`docker run -t`, PM2 PTY).
- **Deterministic port resolution and binding (preserving `scripts/serve.ts` literal startup order):**
  - Explicit port (`--port` or `PORT` set) or non-interactive execution (`!stdout.isTTY || LOG_FORMAT=json`): bind strictly to the requested port. On `EADDRINUSE`, print a concise actionable error (`Port <port> on <host> is already in use. Pass --port <port> or set PORT to choose another port.`) and exit `1` without a stack trace.
  - Interactive loopback default (`stdout.isTTY && LOG_FORMAT !== 'json' && isLoopbackBind(host)` with port unset): before `installAgentShutdown`, probe successive ports up to `+20` (`8080..8100` for dashboard, `6800..6820` for agent) via `selectAvailablePort` so `allowedOrigins` is computed exclusively from the resolved bound port (never authorizing an unrelated process occupying the busy port), and keep literal `const agentServer = Bun.serve(...)` and `const dashboardServer = Bun.serve(...)` with `idleTimeout: 130` and zero `await` between them.
- **Interactive TTY banner vs NDJSON logs:**
  - Non-TTY or `LOG_FORMAT=json`: emit the exact existing structured `logger.info(...)` JSON payload (100% compatible with PM2, systemd/journald, and log collectors).
  - Interactive TTY (`stdout.isTTY && LOG_FORMAT !== 'json'`): print a concise human-readable summary showing dashboard URL (with properly bracketed IPv6 and normalized loopback display for wildcard binds), Bunqueue URL + quick non-blocking `/health` reachability probe (300ms timeout, run only after listeners are open), agent URL + mode (`managed` or `attach-only`), port fallback note if applied, and one-line token remediation hints if remote bridge policy disabled `/agent` or `/api`.
- **Browser launch (`--open`):** after listeners are ready, construct a valid URL (bracketing IPv6 hosts and mapping `0.0.0.0` -> `127.0.0.1` / `::` -> `[::1]`) and spawn a detached OS opener (`open` on macOS, `xdg-open` on Linux, `cmd /c start "" <url>` on Windows) only for validated `http:`/`https:` URLs; ignore opener errors cleanly so headless hosts never crash.
- **Package closure:** add `scripts/serveCli.ts` and `scripts/serveRuntime.ts` to `package.json` `"files"` and `scripts/validate-package-runtime.ts`.

### 5.3 Production-Grade Docker Runtime Proxy and Compose

- **Dual immutable Caddyfiles (zero runtime file writes):**
  - `docker/Caddyfile` (default when `BUNQUEUE_URL` is unset): global options block (`admin off` and `auto_https off` on separate lines) to disable the unused `:2019` admin socket and runtime state writes, plus unchanged `:80` static SPA serving, security headers, gzip/zstd, immutable `/assets/*`, and SPA fallback.
  - `docker/Caddyfile.proxy` (selected when `BUNQUEUE_URL` is set): identical global options, security headers, compression, `/assets/*`, and SPA fallback, plus:
    ```caddyfile
    handle_path /api/* {
    	reverse_proxy {$BUNQUEUE_URL} {
    		flush_interval -1
    		header_up Host {upstream_hostport}
    		header_up -Cookie
    	}
    }
    ```
    (`flush_interval -1` ensures `/api/events` SSE streams flush immediately without buffering; `header_up Host {upstream_hostport}` ensures upstream HTTPS SNI and host-routed brokers match; `header_up -Cookie` prevents dashboard cookies from leaking upstream, matching `scripts/serveHandler.ts`.)
- **Validated entrypoint (`docker/entrypoint.sh`):**
  - POSIX `/bin/sh`, `set -eu`.
  - If arguments are passed (`$# -gt 0`), `exec "$@"` directly.
  - If `BUNQUEUE_URL` is unset or empty, `exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`.
  - If `BUNQUEUE_URL` is set, strip a single trailing `/` if present, validate strictly against `^https?://([A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$` (rejecting paths, whitespace, quotes, braces, newlines, or non-HTTP schemes with exit `1` and a clear stderr error), export normalized `BUNQUEUE_URL`, and `exec caddy run --config /etc/caddy/Caddyfile.proxy --adapter caddyfile`.
  - Backwards-compatible: users bind-mounting a custom `/etc/caddy/Caddyfile` without `BUNQUEUE_URL` continue to work identically.
- **`Dockerfile` updates:**
  - Keep `FROM --platform=$BUILDPLATFORM oven/bun:1.4.5-alpine AS build` and `FROM caddy:2.10-alpine AS runtime`.
  - Copy `docker/Caddyfile`, `docker/Caddyfile.proxy`, and `docker/entrypoint.sh` (`chmod 0755 /usr/local/bin/docker-entrypoint.sh`).
  - Run build-time config validation inside the image build:
    `RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && BUNQUEUE_URL=http://127.0.0.1:6790 caddy validate --config /etc/caddy/Caddyfile.proxy --adapter caddyfile`
  - Set `ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]`, preserving `EXPOSE 80` and the `wget` `HEALTHCHECK`.
- **Root `docker-compose.yml`:**
  - Pairs `bunqueue` (`ghcr.io/egeominotti/bunqueue:latest`, persistent volume `bunqueue-data:/app/data`, healthcheck on `/healthz`, loopback-bound host ports `127.0.0.1:${BUNQUEUE_TCP_PORT:-6789}:6789` and `127.0.0.1:${BUNQUEUE_HTTP_PORT:-6790}:6790`, optional `AUTH_TOKENS=${BUNQUEUE_AUTH_TOKENS:-}`) with `dashboard` (`ghcr.io/egeominotti/bunqueue-dashboard:latest`, `depends_on: bunqueue: condition: service_healthy`, `BUNQUEUE_URL: http://bunqueue:6790`, `ports: ["127.0.0.1:${DASHBOARD_PORT:-8080}:80"]`, `read_only: true`, `restart: unless-stopped`).

### 5.4 Documentation and Automated Test Strategy

- **Docs updated (evergreen, zero patch versions, zero em/en dashes):**
  - `README.md`: lead Quickstart with the 1-line native installer (`curl | sh` / PowerShell), `bunx bunqueue-dashboard`, and 1-command Docker (`-e BUNQUEUE_URL=...` / `docker compose up -d`), plus compact CLI flags summary.
  - `docs/quickstart.md`: code-group tabs for Native Installer (macOS/Linux, Windows), `bunx`, Docker / Compose, and Source, plus CLI flag reference.
  - `docs/deploy/docker.md`: lead with `-e BUNQUEUE_URL=http://bunqueue:6790` and `docker-compose.yml`, keeping custom `Caddyfile` as an advanced customization option.
  - `docs/deploy/pm2.md` & `docs/deploy/index.md`: document the 1-line native installer and new CLI flags (`--port`, `--url`, `--attach`, `--base-path`, `--open`).
- **Automated tests:**
  - `test/bun-version.test.ts`: covers strict `assertRequiredBunVersion` and semver floor `assertSupportedBunVersion` (`>= 1.4.0`).
  - `test/serve-cli.test.ts`: covers all flags, precedence, `--attach`, `--help`, `--version`, `--bq-db-read`, and exit-code-2 validation errors.
  - `test/serve-runtime.test.ts`: covers explicit vs interactive port fallback, TTY banner formatting vs non-TTY JSON logs, and fast broker probe timeout behavior.
  - `test/install-scripts.test.ts`: syntax-checks `install.sh` and `docker/entrypoint.sh` (`sh -n`), runs `install.sh` end-to-end against a real local `Bun.serve` mock release server (latest redirect tag resolution, SHA-256 verification pass, SHA-256 mismatch fail-closed, invalid tag injection rejection, pinned `--version`, atomic upgrade, and `--uninstall`), and tests `docker/entrypoint.sh` URL validation accept/reject cases.

## 6. Left to the Builder

- Exact formatting and spacing of `--help` text and the interactive TTY startup banner.
- Internal helper splits within `scripts/serveCli.ts` and `scripts/serveRuntime.ts` (each must stay well under the 300-line cap).
- Verifying with `docker build` / `caddy validate` locally if Docker daemon is available, and whether `docker-compose.yml` needs `tmpfs: [/config, /data]` under `read_only: true` when `admin off` and `auto_https off` are set in Caddy's global block.
