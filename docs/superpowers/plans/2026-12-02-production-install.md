# Production-Grade Installation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver hyper-fast, single-command, production-grade installation across native verified binaries (`install.sh` / `install.ps1`), unlocked `bunx` + CLI ergonomics (`scripts/serve.ts`), and turnkey Docker runtime proxying + Compose (`Dockerfile`, `docker/`, `docker-compose.yml`).

**Architecture:** Separate CI/repo Bun pinning from the runtime floor (`>= 1.4.0`), isolate CLI argument parsing (`scripts/serveCli.ts`) and interactive startup/port-resolution helpers (`scripts/serveRuntime.ts`) from `scripts/serve.ts` while preserving every static startup/shutdown test invariant, ship rate-limit-free SHA-256-verified installers published via GitHub Pages, and use dual immutable Caddyfiles (`docker/Caddyfile` + `docker/Caddyfile.proxy`) gated by a strictly validated POSIX entrypoint (`docker/entrypoint.sh`) so Docker needs zero runtime file writes.

**Tech Stack:** Bun (TypeScript, `bun test`, `bun fmt`, `bun check`), POSIX `/bin/sh`, PowerShell 5.1+/7+, Caddy 2 Alpine, Docker Compose, VitePress docs.

**Spec:** `docs/superpowers/specs/2026-12-02-production-install-design.md`

## Global Constraints

- Every `.ts` and `.tsx` file must be `<= 300` lines after `bun fmt` (`bun run architecture`).
- Zero Oxlint warnings/errors, zero TypeScript errors, zero `bun run harness` violations.
- Zero em dashes, en dashes, or hardcoded product/runtime patch versions in `README.md`, published `docs/`, or UI copy.
- Existing static source checks on `scripts/serve.ts` must pass: `idleTimeout: 130` present twice, `remoteAgentHandle.beginShutdown()`, `shutdownSignal: proxyShutdown.signal`, `installAgentShutdown(localAgentHandle` before literal `const agentServer = Bun.serve`, and zero `await ` between `const agentServer = Bun.serve` and `stopAccepting.push(() => dashboardServer.stop())`.
- Every new `scripts/*.ts` module imported by `scripts/serve.ts` must be listed in `package.json` `"files"` and asserted in `scripts/validate-package-runtime.ts`.
- Zero new npm dependencies; `bun.lock` stays committed and unchanged.
- Fail-closed security invariants remain untouched (`AGENT_TOKEN`, `BUNQUEUE_TOKEN`, Host/Origin allowlists, memory-only secrets, disabled unsafe mutations).
- Work on a dedicated feature branch (e.g. `feat/production-install`), never committing directly to `main`.

## Review Focus

- Multi-digit minor/major and build-metadata Bun versions (`1.10.0`, `1.4.5+abc`, `2.0.0`) must compare numerically (not lexicographically) and reject `< 1.4.0` or malformed strings in `assertSupportedBunVersion` (pinned in Task 1).
- Invalid CLI `--url` schemes (`ftp://`, `javascript:`), trailing slashes, and IPv6 / wildcard `--host` values (`::1`, `0.0.0.0`, `::`) must either reject cleanly with exit code 2 or normalize into valid bracketed local URLs for display and `--open` (pinned in Tasks 2 and 3).
- Interactive loopback port fallback (`8080` -> `8081`) must compute `allowedOrigins` strictly from the bound port and never include the occupied port (`8080`) (pinned in Task 3).
- Hostile `releases/latest` redirects (path traversal tags) or mismatched/missing `SHA256SUMS` entries in `install.sh` must fail closed, leave zero temp or partial files in `$INSTALL_DIR`, and preserve any existing installed binary (pinned in Task 4).
- Malicious `BUNQUEUE_URL` inputs to `docker/entrypoint.sh` (spaces, newlines, Caddy braces, paths, `file://`) must exit `1` without invoking `caddy`, while valid origins with a single trailing slash normalize cleanly (pinned in Task 5).

---

### Task 1: Bun Runtime Version Floor and Global `LOG_FORMAT=json`

**Files:**
- Modify: `scripts/bunVersion.ts`
- Modify: `scripts/check-bun-version.ts`
- Modify: `scripts/dev.ts`
- Modify: `agent/index.ts`
- Modify: `agent/logger.ts`
- Modify: `package.json` (`description`, `engines.bun`)
- Test: `test/bun-version.test.ts`
- Test: `test/agent-logger.test.ts`

**Interfaces:**
- Consumes: none.
- Produces:
  - `scripts/bunVersion.ts`:
    - `export const REQUIRED_BUN_VERSION = '1.4.5'`
    - `export const MIN_BUN_VERSION = '1.4.0'`
    - `export function isSupportedBunVersion(version?: string): boolean`
    - `export function assertSupportedBunVersion(version?: string): void`
    - `export function assertRequiredBunVersion(version?: string): void`
  - `agent/logger.ts`:
    - `export function shouldUsePrettyLogs(stdoutIsTTY?: boolean, env?: Record<string, string | undefined>): boolean`

- [ ] **Step 1: Write failing tests for semver runtime floor and `LOG_FORMAT=json`**

Update `test/bun-version.test.ts` to test:
- `assertRequiredBunVersion` accepts exact `'1.4.5'` and rejects `'1.4.4'`, `'1.5.0'`.
- `isSupportedBunVersion` and `assertSupportedBunVersion` accept `'1.4.0'`, `'1.4.5'`, `'1.4.6'`, `'1.10.0'`, `'1.4.5+abc123'`, `'2.0.0'` and reject `'1.3.10'`, `'1.3.99'`, `'0.9.0'`, `''`, `'invalid'`, `'1.4'`, `'1.4.0-canary.1'`, with error message naming `MIN_BUN_VERSION`.

Extend `test/agent-logger.test.ts` to test:
- `shouldUsePrettyLogs(true, {}) === true`
- `shouldUsePrettyLogs(false, {}) === false`
- `shouldUsePrettyLogs(true, { LOG_FORMAT: 'json' }) === false`
- `shouldUsePrettyLogs(true, { LOG_FORMAT: 'JSON' }) === false`
- `shouldUsePrettyLogs(true, { LOG_FORMAT: 'pretty' }) === true`

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test test/bun-version.test.ts test/agent-logger.test.ts`
Expected: FAIL because `MIN_BUN_VERSION`, `isSupportedBunVersion`, `assertSupportedBunVersion`, and `shouldUsePrettyLogs` do not exist yet.

- [ ] **Step 3: Implement version policy split, `LOG_FORMAT=json`, and runtime entrypoint updates**

- In `scripts/bunVersion.ts`: export `MIN_BUN_VERSION = '1.4.0'`, parse strict `^(\d+)\.(\d+)\.(\d+)(?:\+[0-9A-Za-z.-]+)?$` into numeric tuple `[major, minor, patch]` (rejecting prereleases and malformed strings), compare numerically `>= [1, 4, 0]` in `isSupportedBunVersion`, throw a clear error in `assertSupportedBunVersion`, and preserve `assertRequiredBunVersion` for exact `REQUIRED_BUN_VERSION` CI checks.
- In `scripts/check-bun-version.ts`: verify `pkg.engines?.bun === '>=' + MIN_BUN_VERSION` while keeping exact `REQUIRED_BUN_VERSION` checks on `.bun-version`, `packageManager`, `bun-types`, `Dockerfile`, and workflows.
- In `package.json`: set `"engines": { "bun": ">=1.4.0" }` and update `"description"` to `"Web dashboard and local control plane for Bunqueue (queues, jobs, DLQ, flows, workflows, cron, metrics, SQLite, S3 backups). Run with bunx bunqueue-dashboard."`.
- In `scripts/dev.ts` and `agent/index.ts`: switch top-level runtime guard from `assertRequiredBunVersion()` to `assertSupportedBunVersion()`.
- In `agent/logger.ts`: export `shouldUsePrettyLogs(stdoutIsTTY = !!process.stdout.isTTY, env = process.env): boolean` returning `Boolean(stdoutIsTTY) && (env.LOG_FORMAT ?? '').trim().toLowerCase() !== 'json'`, and initialize `isTTY = shouldUsePrettyLogs()`.

- [ ] **Step 4: Run targeted tests and checks**

Run: `bun test test/bun-version.test.ts test/agent-logger.test.ts && bun run version:check && bun run agent:check`
Expected: all tests pass, `version:check` passes, `agent:check` reports 0 errors/warnings.

- [ ] **Step 5: Commit**

```bash
git add scripts/bunVersion.ts scripts/check-bun-version.ts scripts/dev.ts agent/index.ts agent/logger.ts package.json test/bun-version.test.ts test/agent-logger.test.ts
git commit -m "feat: allow Bun >=1.4.0 at runtime and add LOG_FORMAT=json support"
```

---

### Task 2: Strict Standalone CLI Parser (`scripts/serveCli.ts`)

**Files:**
- Create: `scripts/serveCli.ts`
- Test: `test/serve-cli.test.ts`

**Interfaces:**
- Consumes:
  - `resolveBasePath` from `./servePolicy`
  - `version` from `../package.json`
- Produces:
  - `scripts/serveCli.ts`:
    - `export interface ServeCliConfig { port: number; portExplicit: boolean; host: string; api: string; agentPort: number; agentPortExplicit: boolean; basePath: string; attach: boolean; openBrowser: boolean; }`
    - `export type ServeCliAction = { mode: 'db-read' } | { mode: 'help'; exitCode: 0; text: string } | { mode: 'version'; exitCode: 0; text: string } | { mode: 'error'; exitCode: 2; message: string } | { mode: 'serve'; config: ServeCliConfig }`
    - `export const SERVE_HELP_TEXT: string`
    - `export function parseServeCli(argv: readonly string[], env?: Record<string, string | undefined>): ServeCliAction`
    - `export function normalizeApiOrigin(raw: string): string` (validates `http:`/`https:`, rejects userinfo/non-http schemes, strips trailing slashes)

- [ ] **Step 1: Write failing unit tests in `test/serve-cli.test.ts`**

Cover:
- Default env & empty `argv`: `port: 8080`, `portExplicit: false`, `host: '127.0.0.1'`, `api: 'http://localhost:6790'`, `agentPort: 6800`, `agentPortExplicit: false`, `basePath: ''`, `attach: false`, `openBrowser: false`.
- `--bq-db-read` returns `{ mode: 'db-read' }`.
- `-h` and `--help` return `{ mode: 'help', exitCode: 0 }` containing key flags (`--port`, `--host`, `--url`, `--attach`, `--open`, `--base-path`, `--agent-port`, `--version`).
- `-v` and `--version` return `{ mode: 'version', exitCode: 0, text: 'bunqueue-dashboard <pkg.version>' }`.
- All flags in both space-separated (`-p 9090 -u https://q.example.com/ --host 0.0.0.0 --agent-port 6900 --base-path /ops --attach -o`) and `=` forms (`--port=9090`, `--url=http://127.0.0.1:6790///`, `--base-path=/ops/`).
- Precedence: CLI flags override env vars (`PORT`, `BIND_ADDR`, `BUNQUEUE_URL`, `AGENT_PORT`, `BASE_PATH`, `BUNQUEUE_MANAGED`), and `PORT` / `AGENT_PORT` env vars set `portExplicit: true` / `agentPortExplicit: true`.
- `BUNQUEUE_MANAGED=0` sets `attach: true`.
- Error cases returning `{ mode: 'error', exitCode: 2 }`: unknown flag (`--wat`), stray positional arg (`start`), missing value (`--port`), invalid ports (`0`, `65536`, `abc`, `80.5`), invalid URLs (`ftp://host:6790`, `javascript:alert(1)`, `not-a-url`, `http://user:pass@host:6790`), invalid `--base-path` (`../escape`, `no-leading-slash`).

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/serve-cli.test.ts`
Expected: FAIL because `scripts/serveCli.ts` does not exist.

- [ ] **Step 3: Implement `scripts/serveCli.ts`**

Implement `normalizeApiOrigin`, `SERVE_HELP_TEXT`, and `parseServeCli` in `scripts/serveCli.ts` (`<= 220` lines, pure functions, static `import pkg from '../package.json'`). Validate `PORT` and `AGENT_PORT` when provided via env or CLI (`1..65535` integer). Preserve `BUNQUEUE_URL` stripping trailing `/` while keeping path prefix if someone intentionally proxies a sub-path broker, rejecting non-`http:`/`https:` schemes and embedded credentials (`url.username || url.password`).

- [ ] **Step 4: Run tests and agent checks**

Run: `bun test test/serve-cli.test.ts && bun run agent:check`
Expected: PASS with 0 lint/type/size errors.

- [ ] **Step 5: Commit**

```bash
git add scripts/serveCli.ts test/serve-cli.test.ts
git commit -m "feat: add strict CLI parser for bunqueue-dashboard standalone server"
```

---

### Task 3: Startup Runtime Helpers and `scripts/serve.ts` Integration

**Files:**
- Create: `scripts/serveRuntime.ts`
- Modify: `scripts/serve.ts`
- Modify: `package.json` (`files` array)
- Modify: `scripts/validate-package-runtime.ts` (`required` runtime closure list)
- Test: `test/serve-runtime.test.ts`

**Interfaces:**
- Consumes:
  - `parseServeCli`, `type ServeCliConfig` from `./serveCli`
  - `assertSupportedBunVersion` from `./bunVersion`
  - `shouldUsePrettyLogs` from `../agent/logger`
  - `isLoopbackBind` from `./servePolicy`
- Produces:
  - `scripts/serveRuntime.ts`:
    - `export interface PortSelection { port: number; fallbackFrom?: number }`
    - `export function formatBindUrl(host: string, port: number, path?: string): string` (brackets IPv6 hosts)
    - `export function buildBrowserOpenUrl(host: string, port: number, basePath: string): string` (maps `0.0.0.0` -> `127.0.0.1`, `::` -> `[::1]`, brackets IPv6)
    - `export function selectAvailablePort(preferredPort: number, host: string, options: { allowFallback: boolean; maxAttempts?: number }): Promise<PortSelection>`
    - `export function buildLoopbackOrigins(port: number, extraOrigins: readonly string[]): string[]`
    - `export function probeBrokerHealth(apiUrl: string, timeoutMs?: number): Promise<'connected' | 'unreachable'>`
    - `export function formatInteractiveBanner(info: { version: string; dashboardUrl: string; apiUrl: string; brokerState: 'connected' | 'unreachable'; agentUrl: string; managementMode: string; portFallbackFrom?: number; agentPortFallbackFrom?: number; warnings: string[] }): string`
    - `export function formatBindError(err: unknown, label: string, host: string, port: number): string | null`
    - `export function openBrowserUrl(url: string, platform?: NodeJS.Platform): void`

- [ ] **Step 1: Write failing unit tests in `test/serve-runtime.test.ts`**

Cover:
- `formatBindUrl`: `'127.0.0.1'`, `'::1'` -> `'http://[::1]:8080/'`, `'[::1]'` -> `'http://[::1]:8080/'`, sub-path `'/ops'`.
- `buildBrowserOpenUrl`: `'0.0.0.0'` -> `'http://127.0.0.1:8080/'`, `'::'` -> `'http://[::1]:8080/'`, `'::1'` -> `'http://[::1]:8080/ops/'`.
- `selectAvailablePort`:
  - Occupies an ephemeral loopback port with `Bun.serve`, asserts `allowFallback: true` picks `busyPort + 1` with `fallbackFrom: busyPort`.
  - Asserts `allowFallback: false` returns `{ port: busyPort }` without shifting (leaving `Bun.serve` to fail strictly on explicit port).
- `buildLoopbackOrigins(8081, ['http://localhost:5273'])`: includes `'http://localhost:8081'` and `'http://127.0.0.1:8081'`, does NOT include `'http://localhost:8080'` or `'http://127.0.0.1:8080'`.
- `probeBrokerHealth`: returns `'connected'` against a local mock `/health` server (HTTP 200), `'unreachable'` against a closed port (`http://127.0.0.1:1`) within timeout.
- `formatInteractiveBanner`: includes version, dashboard URL, fallback notice when `portFallbackFrom` is set, connected vs unreachable hint, agent URL + mode, and remote token warnings.
- `formatBindError`: turns `EADDRINUSE` error into actionable one-liner naming the port and `--port`; returns `null` for unrelated errors.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/serve-runtime.test.ts`
Expected: FAIL because `scripts/serveRuntime.ts` does not exist.

- [ ] **Step 3: Implement `scripts/serveRuntime.ts` and integrate into `scripts/serve.ts`, `package.json`, and `scripts/validate-package-runtime.ts`**

- Implement `scripts/serveRuntime.ts` (`<= 220` lines). In `selectAvailablePort`, probe binding with `node:net` `createServer` on `(port, host)` and close cleanly before returning the free port (up to `maxAttempts = 20`). In `openBrowserUrl`, validate `http:`/`https:` scheme via `new URL(url)` and spawn detached `open` / `xdg-open` / `cmd /c start "" <url>` inside `try/catch`.
- Update `scripts/serve.ts` (`<= 260` lines):
  - Call `assertSupportedBunVersion()`.
  - Parse CLI in `if (import.meta.main)` via `parseServeCli(process.argv.slice(2), process.env)`: handle `db-read`, `help`, `version`, `error` (stderr + `process.exit(2)`), or call `main(action.config)`.
  - Build effective env with `BUNQUEUE_MANAGED: '0'` when `config.attach` is true.
  - Determine `interactive = shouldUsePrettyLogs()`.
  - Before `installAgentShutdown`: resolve `portSelection` and `agentPortSelection` via `selectAvailablePort` (`allowFallback: interactive && !explicit && isLoopbackBind(host)`). Compute `allowedOrigins = buildLoopbackOrigins(portSelection.port, resolveAllowedOrigins())` strictly from `portSelection.port` (never the occupied port!).
  - Keep literal `installAgentShutdown(localAgentHandle, { stopAccepting })` BEFORE literal `const agentServer = Bun.serve({ ... idleTimeout: 130 ... })` and `const dashboardServer = Bun.serve({ ... idleTimeout: 130 ... })` with zero `await ` between `agentServer` and `stopAccepting.push(() => dashboardServer.stop())`.
  - Wrap `main` startup errors in a catch that formats `EADDRINUSE` cleanly via `formatBindError` (`console.error` + `process.exit(1)`).
  - After both listeners are up: if `!interactive`, emit existing `logger.info({...}, 'bunqueue dashboard (standalone) ready')`. If `interactive`, run `probeBrokerHealth(api, 300)` and print `formatInteractiveBanner(...)`; if `config.openBrowser`, call `openBrowserUrl(buildBrowserOpenUrl(host, port, basePath))`.
- Add `"scripts/serveCli.ts"` and `"scripts/serveRuntime.ts"` to `package.json` `"files"` and to `required` in `scripts/validate-package-runtime.ts`.

- [ ] **Step 4: Run unit, static, and package/runtime smoke tests**

Run: `bun test test/serve-cli.test.ts test/serve-runtime.test.ts test/audit-batch-c-serve.test.ts test/scripts-fixes-06.test.ts && bun run agent:check && bun run test:package && bun run test:runtime`
Expected: all unit tests, `agent:check`, `test:package`, and `test:runtime` pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/serveRuntime.ts scripts/serve.ts package.json scripts/validate-package-runtime.ts test/serve-runtime.test.ts
git commit -m "feat: add CLI flags, port fallback, and interactive startup UX to serve.ts"
```

---

### Task 4: Production-Grade Native Installers (`install.sh`, `install.ps1`) and Pages Publish

**Files:**
- Create: `install.sh` (mode `0755`)
- Create: `install.ps1`
- Modify: `.github/workflows/pages.yml`
- Test: `test/install-scripts.test.ts`

**Interfaces:**
- Consumes: GitHub Release asset naming (`bunqueue-dashboard-<tag>-<os>-<arch>` / `.exe` and `SHA256SUMS` from `.github/workflows/release.yml`).
- Produces:
  - `install.sh`: flags `--version`, `--dir`, `--uninstall`, `-h`/`--help`; env overrides `BUNQUEUE_DASHBOARD_VERSION`, `BUNQUEUE_DASHBOARD_INSTALL_DIR`, `BUNQUEUE_DASHBOARD_RELEASE_BASE_URL`.
  - `install.ps1`: params `-Version`, `-InstallDir`, `-NoModifyPath`, `-Uninstall`; env overrides `BUNQUEUE_DASHBOARD_VERSION`, `BUNQUEUE_DASHBOARD_INSTALL_DIR`, `BUNQUEUE_DASHBOARD_RELEASE_BASE_URL`.
  - GitHub Pages URLs: `/install.sh` and `/install.ps1` copied into `dist/` by `.github/workflows/pages.yml`.

- [ ] **Step 1: Write failing end-to-end installer tests in `test/install-scripts.test.ts`**

Using a local `Bun.serve` mock GitHub Releases server (serving `/latest` -> 302 `/releases/tag/v1.9.0`, `/download/v1.9.0/bunqueue-dashboard-v1.9.0-<os>-<arch>`, `/download/v1.9.0/SHA256SUMS`, plus a second tag `v1.9.1` and hostile endpoints):
- `sh -n install.sh` exits `0` (valid POSIX sh syntax).
- Fresh install resolving `latest` via 302 redirect: downloads asset, verifies SHA-256, installs executable `0755` into temp `$INSTALL_DIR/bunqueue-dashboard` with exact payload bytes, does not execute the binary, prints PATH hint when dir is not in `PATH`, leaves zero temp files behind.
- Atomic upgrade: installing `--version v1.9.1` replaces existing `v1.9.0` binary cleanly with `v1.9.1` bytes.
- SHA-256 mismatch: returns non-zero exit, prints mismatch error, leaves existing binary untouched (or zero binary on fresh dir).
- Missing asset entry in `SHA256SUMS`: fails closed with non-zero exit.
- Hostile redirect tag (`v1.0.0/../../evil` or `not-a-tag`): fails closed with non-zero exit and zero writes.
- `--uninstall`: removes `$INSTALL_DIR/bunqueue-dashboard` cleanly and exits `0` (also idempotent when already absent).
- `install.ps1` structural check: verifies strict mode, TLS 1.2, `Get-FileHash -Algorithm SHA256`, tag regex validation, `-NoModifyPath`, `-Uninstall`, and zero `api.github.com` calls.
- `.github/workflows/pages.yml` copies `install.sh` and `install.ps1` into `dist/`.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/install-scripts.test.ts`
Expected: FAIL because `install.sh` and `install.ps1` do not exist yet.

- [ ] **Step 3: Implement `install.sh`, `install.ps1`, and update `.github/workflows/pages.yml`**

- Write `install.sh` (`chmod 0755`): POSIX `/bin/sh`, `set -eu`, `trap` temp cleanup, OS/arch detection including macOS Rosetta `sysctl.proc_translated`, HTTPS-only `curl --proto '=https' --tlsv1.2` (permitting HTTP only for `http://127.0.0.1` / `http://localhost` test override), rate-limit-free redirect tag resolution, strict tag regex validation, mandatory SHA-256 check (`sha256sum` / `shasum -a 256` / `openssl dgst -sha256`), atomic staging + `mv -f`, no binary execution, no shell rc mutation.
- Write `install.ps1`: `Set-StrictMode -Version Latest`, TLS 1.2, rate-limit-free redirect tag resolution, strict tag validation, `Get-FileHash -Algorithm SHA256` verification against `SHA256SUMS`, atomic replace in `$InstallDir`, User `Path` update unless `-NoModifyPath`, `-Uninstall` support.
- Update `.github/workflows/pages.yml`: add a step before `Upload Pages artifact` copying `install.sh` and `install.ps1` to `dist/`.

- [ ] **Step 4: Run installer tests and checks**

Run: `bun test test/install-scripts.test.ts && bun run agent:check`
Expected: PASS across all positive and fail-closed security test cases.

- [ ] **Step 5: Commit**

```bash
git add install.sh install.ps1 .github/workflows/pages.yml test/install-scripts.test.ts
git commit -m "feat: add SHA-256 verified native installers and publish via GitHub Pages"
```

---

### Task 5: Production-Grade Docker Runtime Proxy, Compose Stack, Evergreen Docs, and Full Verification

**Files:**
- Modify: `docker/Caddyfile`
- Create: `docker/Caddyfile.proxy`
- Create: `docker/entrypoint.sh` (mode `0755`)
- Modify: `Dockerfile`
- Create: `docker-compose.yml`
- Test: `test/docker-entrypoint.test.ts`
- Modify: `README.md`
- Modify: `docs/quickstart.md`
- Modify: `docs/deploy/docker.md`
- Modify: `docs/deploy/pm2.md`
- Modify: `docs/deploy/index.md`

**Interfaces:**
- Consumes: `docker/Caddyfile` security headers & SPA routing contract.
- Produces:
  - `docker/Caddyfile` & `docker/Caddyfile.proxy` (global `admin off`, `auto_https off`; proxy adds `handle_path /api/*` with `reverse_proxy {$BUNQUEUE_URL}`, `flush_interval -1`, `header_up Host {upstream_hostport}`, `header_up -Cookie`).
  - `docker/entrypoint.sh` (accepts `CADDY_BIN` and `CADDY_CONFIG_DIR` override hooks only if needed for offline unit testing, or mocks `PATH` with a stub `caddy` script in tests — preferring `PATH` stub so zero test-only env vars exist in production!).
  - `docker-compose.yml` (root stack pairing `ghcr.io/egeominotti/bunqueue:latest` + `ghcr.io/egeominotti/bunqueue-dashboard:latest` on `127.0.0.1` host ports).

- [ ] **Step 1: Write failing tests in `test/docker-entrypoint.test.ts`**

Using a temporary stub `caddy` executable prepended to `PATH` (capturing invoked args and `BUNQUEUE_URL` env):
- `sh -n docker/entrypoint.sh` exits `0`.
- Unset or empty `BUNQUEUE_URL`: invokes `caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`.
- Valid `BUNQUEUE_URL` values (`http://bunqueue:6790`, `http://bunqueue:6790/`, `https://queue.example.com:8443`, `http://[::1]:6790/`): invokes `caddy run --config /etc/caddy/Caddyfile.proxy --adapter caddyfile` with normalized `BUNQUEUE_URL` (single trailing slash stripped).
- Malicious / invalid `BUNQUEUE_URL` values (`http://bunqueue:6790/path`, `http://bunqueue:6790 { respond 200 }`, `http://bunqueue:6790\nrespond 200`, `http://bunqueue:99999`, `http://bunqueue:0`, `file:///etc/passwd`, `ftp://bunqueue:6790`, `bunqueue:6790`): exit `1`, emit clear error to stderr, and NEVER invoke `caddy`.
- Custom command passthrough (`docker/entrypoint.sh custom-cmd --arg`): executes `custom-cmd --arg` directly without running `caddy`.
- Static checks on `docker/Caddyfile`, `docker/Caddyfile.proxy`, `Dockerfile`, and `docker-compose.yml`: verifies `admin off`, `auto_https off`, `flush_interval -1`, `header_up Host {upstream_hostport}`, `header_up -Cookie`, `caddy validate` in `Dockerfile`, loopback host bindings in `docker-compose.yml`.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/docker-entrypoint.test.ts`
Expected: FAIL because `docker/entrypoint.sh` and `docker/Caddyfile.proxy` do not exist yet.

- [ ] **Step 3: Implement Docker proxy files, `Dockerfile`, `docker-compose.yml`, and evergreen docs**

- Update `docker/Caddyfile`: add global block (`admin off` and `auto_https off` on separate lines) while preserving all existing `:80` directives.
- Create `docker/Caddyfile.proxy`: identical global block and `:80` directives plus `handle_path /api/* { reverse_proxy {$BUNQUEUE_URL} { flush_interval -1; header_up Host {upstream_hostport}; header_up -Cookie } }` (with proper Caddyfile newline syntax, no semicolons).
- Create `docker/entrypoint.sh` (`chmod 0755`): strict POSIX `sh`, validates `BUNQUEUE_URL` against `^https?://([A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$` after stripping a single trailing `/`, rejects empty host/port out-of-range/newlines/braces/paths, selects `/etc/caddy/Caddyfile` vs `/etc/caddy/Caddyfile.proxy` via `exec caddy run ...`.
- Update `Dockerfile`: copy both Caddyfiles and `docker/entrypoint.sh` (`chmod 0755 /usr/local/bin/docker-entrypoint.sh`), run build-time `caddy validate` on both configs (`BUNQUEUE_URL=http://127.0.0.1:6790` for `.proxy`), set `ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]`, preserve pinned `oven/bun:1.4.5-alpine AS build`, `EXPOSE 80`, and `HEALTHCHECK`.
- Create `docker-compose.yml` in repo root wiring `ghcr.io/egeominotti/bunqueue:latest` (persistent volume `bunqueue-data:/app/data`, loopback ports `127.0.0.1:${BUNQUEUE_TCP_PORT:-6789}:6789` and `127.0.0.1:${BUNQUEUE_HTTP_PORT:-6790}:6790`, optional `AUTH_TOKENS=${BUNQUEUE_AUTH_TOKENS:-}`, healthcheck) + `ghcr.io/egeominotti/bunqueue-dashboard:latest` (`BUNQUEUE_URL: http://bunqueue:6790`, `ports: ["127.0.0.1:${DASHBOARD_PORT:-8080}:80"]`, `read_only: true`, `depends_on: bunqueue: condition: service_healthy`, `restart: unless-stopped`).
- Update `README.md`, `docs/quickstart.md`, `docs/deploy/docker.md`, `docs/deploy/pm2.md`, and `docs/deploy/index.md` to showcase all 3 one-command install methods (Native verified installer `curl | sh` & `irm | iex`, `bunx bunqueue-dashboard`, and 1-command Docker `-e BUNQUEUE_URL=...` / `docker compose up -d`) plus CLI flags (`--port`, `--host`, `--url`, `--attach`, `--open`, `--base-path`, `--agent-port`, `--help`, `--version`), keeping zero hardcoded versions and zero em/en dashes.

- [ ] **Step 4: Run tests, Docker verification (if daemon running), and full quality gate**

Run:
```bash
bun test test/docker-entrypoint.test.ts
bun run quality:static
bun run quality:unit
bun run test:package
bun run test:runtime
bun run test:e2e:docs
docker compose config --quiet
```
If the local Docker daemon is running, also build and smoke-test the image (`docker build -t bunqueue-dashboard:test .`, verify both default SPA mode and `-e BUNQUEUE_URL=...` proxy mode + `--read-only`).
Also run `graphify update .` if `graphify-out/graph.json` exists.
Expected: 0 failures, 0 lint warnings, 0 harness violations, coverage floors met, docs E2E passing.

- [ ] **Step 5: Commit**

```bash
git add docker/Caddyfile docker/Caddyfile.proxy docker/entrypoint.sh Dockerfile docker-compose.yml test/docker-entrypoint.test.ts README.md docs/quickstart.md docs/deploy/docker.md docs/deploy/pm2.md docs/deploy/index.md
git commit -m "feat: add runtime Docker /api proxy, Compose stack, and updated install docs"
```
