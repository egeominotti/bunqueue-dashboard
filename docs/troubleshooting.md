---
title: Troubleshooting
description: Match an error message or symptom to its cause and fix, from install problems to tokens, proxies, and disabled buttons.
---

# Troubleshooting

Find the message or symptom you see, then apply the fix. Start with [Diagnostics](/guide/diagnostics) inside the dashboard when Bunqueue itself looks unhealthy.

## Install and start

| You see | Cause | Fix |
| --- | --- | --- |
| `command not found: bunqueue-dashboard` | The install folder is not on your `PATH` | Add `~/.local/bin` to `PATH`, or reinstall with `--dir <path>` |
| The server starts on a port other than `8080` | Port `8080` was busy in an interactive terminal | Use the URL printed at startup, or pass `--port` |
| Startup stops with `Invalid ... value` | A setting has a value the server does not accept | Fix the variable named in the message. See [Configuration](/configuration). |
| The Docker container exits at once | `BUNQUEUE_URL`, `DASHBOARD_BROKERS`, `PORT`, or a boolean is invalid | Read `docker logs`: the entrypoint prints the rejected value |
| `bind: permission denied` in a non-root container | The runtime does not let a non-root user bind port `80` | Set `PORT` to a port above `1023` |

## Connecting to Bunqueue

| You see | Cause | Fix |
| --- | --- | --- |
| `bunqueue unreachable at ...` (`502`) | Nothing answers at the Bunqueue URL | Press **Start Bunqueue** on the page, or fix `--url` / `BUNQUEUE_URL` |
| `does not match the agent-managed Bunqueue server` | With `--attach`, the control agent looks for Bunqueue on `HTTP_PORT` and `TCP_PORT` (default `6790` and `6789`) | Set `HTTP_PORT` and `TCP_PORT` on the dashboard server to the ports of your Bunqueue |
| The dashboard loads but every page shows an error | The active node points at the wrong URL | Open [Settings](/guide/settings) and press **Test connection** |
| `401` from Bunqueue | Bunqueue has `AUTH_TOKENS` set | Enter the token in [Settings](/guide/settings) |
| Requests fail only on a static host | The browser calls Bunqueue directly and CORS blocks it | Set `CORS_ALLOW_ORIGIN` on Bunqueue to the dashboard origin, or use a same-origin `/api` proxy |
| Pages load, but every change fails with `Bunqueue refuses changes from ...` | A proxy rewrites `Host` and forwards the browser's `Origin`, so Bunqueue sees a cross-origin page | Add the dashboard origin to `CORS_ALLOW_ORIGIN` on Bunqueue, or keep the original `Host` in your proxy |
| `host.docker.internal` does not resolve | Docker on Linux does not define it | Add `--add-host=host.docker.internal:host-gateway` |
| `Unknown broker` (`404`) | The id in `/brokers/<id>` is not in `DASHBOARD_BROKERS` | Fix the id, or add the broker and restart |

## Remote access and tokens

| You see | Cause | Fix |
| --- | --- | --- |
| `403 Host not allowed` | You opened the dashboard through a name or IP it does not know | Add that origin to `AGENT_ALLOWED_ORIGINS` |
| `403 Origin not allowed` | A page on another origin called the API | Add that origin to `AGENT_ALLOWED_ORIGINS`, or open the dashboard on its own URL |
| `403` with `Set BUNQUEUE_TOKEN to expose it` | Remote or proxied access without tokens | Set `BUNQUEUE_TOKEN` and `AGENT_TOKEN` on the server |
| `401 A valid BUNQUEUE_TOKEN bearer token is required` | The browser has no token, or the wrong one | Enter both tokens in [Settings](/guide/settings) |
| `429 Too many failed sign-in attempts` | Too many wrong tokens from your address | Wait for the lockout to end (`300` seconds by default), then use the right token |
| Every user is locked out together behind a proxy | The server sees the proxy as the client | Set `TRUST_PROXY=1` and make the proxy set `X-Forwarded-For` and overwrite `X-Forwarded-Host`. See [PM2 & All-in-One](/deploy/pm2#remote-access). |
| A node URL is refused in Settings | The server allows connections only through itself | Ask an administrator to add the broker to `DASHBOARD_BROKERS` |

## Buttons and screens

| You see | Cause | Fix |
| --- | --- | --- |
| A **READ-ONLY** banner and `403` on changes | The server runs with `DASHBOARD_READ_ONLY=1` | Expected. Use a writable deployment to make changes. |
| No **Start** button on Server Control | Attach mode (`--attach`), or the Docker image | Expected. Run the binary or `bunx` without `--attach` to manage a local Bunqueue. |
| Retry, Remove, Purge, Drain, Clean, or Obliterate is greyed out | A fail-closed safety gate | Expected. See [Known Issues](/known-issues). |
| Database, Flow, or Workflow actions are unavailable | The node has no reachable control agent | Run the all-in-one server, and check **Test agent** in [Settings](/guide/settings) |
| Tokens are gone after a reload | Tokens live in browser memory only | Enter them again. This is by design. |
| `/-/metrics` returns `401`, `403`, or `404` | Token missing, request not from loopback, or metrics off | Set `DASHBOARD_METRICS_TOKEN` and send it as a bearer token |

## Still stuck

1. Run `bunqueue-dashboard --version` and note the result.
2. Set `LOG_LEVEL=debug` and reproduce the problem.
3. Open an issue on [GitHub](https://github.com/egeominotti/bunqueue-dashboard/issues) with the version, the command you ran, and the log lines. Remove tokens first.

## Related

- [Configuration](/configuration): every flag and variable.
- [Known Issues](/known-issues): limits that are intentional.
- [PM2 & All-in-One](/deploy/pm2): reverse proxy and LAN setup.
