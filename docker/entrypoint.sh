#!/bin/sh
set -eu

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

NL='
'
CR="$(printf '\r')"

trim() {
  printf '%s' "$1" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'
}

# Strict boolean: a typo must fail the start, never pick a mode silently.
# Prints on/off, or $3 when the value is empty.
flag() {
  value="$(trim "$2" | tr '[:upper:]' '[:lower:]')"
  case "$value" in
    1|true|yes|on) echo on ;;
    0|false|no|off) echo off ;;
    '') echo "$3" ;;
    *)
      printf 'Error: Invalid %s "%s": use 1/true or 0/false.\n' "$1" "$2" >&2
      return 1
      ;;
  esac
}

# Validates an upstream URL and prints it without trailing slashes. Only
# http(s)://host[:port] passes: the value lands in the Caddyfile, so anything
# else (paths, spaces, braces, line breaks) could change the configuration.
upstream_url() {
  name="$1"
  raw="$2"
  case "$raw" in
    *"$NL"*|*"$CR"*)
      printf 'Error: %s must not contain line breaks.\n' "$name" >&2
      return 1
      ;;
  esac
  trimmed="$(trim "$raw")"
  url="${trimmed%/}"
  if ! printf '%s\n' "$url" | grep -Eq '^https?://([A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$'; then
    printf 'Error: Invalid %s "%s". Expected http(s)://host[:port] with no path or whitespace.\n' "$name" "$trimmed" >&2
    return 1
  fi
  authority="${url#*://}"
  host_part="$authority"
  port_part=""
  case "$authority" in
    \[*\]:*)
      port_part="${authority##*]:}"
      host_part="${authority%:*}"
      ;;
    \[*\])
      host_part="$authority"
      ;;
    *:*)
      port_part="${authority##*:}"
      host_part="${authority%:*}"
      ;;
  esac
  if [ -z "$host_part" ]; then
    printf 'Error: Invalid %s "%s": missing host.\n' "$name" "$trimmed" >&2
    return 1
  fi
  if [ -n "$port_part" ]; then
    port_num="$(printf '%s' "$port_part" | sed 's/^0*//')"
    if [ -z "$port_num" ] || [ "$port_num" -lt 1 ] || [ "$port_num" -gt 65535 ]; then
      printf 'Error: Invalid %s "%s": port must be between 1 and 65535.\n' "$name" "$trimmed" >&2
      return 1
    fi
  fi
  printf '%s' "$url"
}

# Viewer mode: strict boolean, so a typo never leaves a read-only deployment writable.
DASHBOARD_READ_ONLY_MODE="$(flag DASHBOARD_READ_ONLY "${DASHBOARD_READ_ONLY:-}" off)" || exit 1
export DASHBOARD_READ_ONLY_MODE

# Listen port: 80 by default; a non-root container needs one above 1023.
LISTEN_PORT="$(trim "${PORT:-80}")"
if ! printf '%s\n' "$LISTEN_PORT" | grep -Eq '^[0-9]{1,5}$' || [ "$LISTEN_PORT" -lt 1 ] || [ "$LISTEN_PORT" -gt 65535 ]; then
  printf 'Error: Invalid PORT "%s": use an integer between 1 and 65535.\n' "${PORT:-}" >&2
  exit 1
fi
PORT="$(printf '%s' "$LISTEN_PORT" | sed 's/^0*//')"
export PORT

# Prometheus metrics: only behind a bearer token, which lands in the Caddyfile
# matcher, hence the strict character set (no quotes, braces, spaces or *).
METRICS_TOKEN="$(trim "${DASHBOARD_METRICS_TOKEN:-}")"
if [ -n "$METRICS_TOKEN" ]; then
  if [ "${#METRICS_TOKEN}" -lt 16 ] || [ "${#METRICS_TOKEN}" -gt 256 ] ||
    ! printf '%s\n' "$METRICS_TOKEN" | grep -Eq '^[A-Za-z0-9._~+/=-]+$'; then
    printf 'Error: Invalid DASHBOARD_METRICS_TOKEN: use 16 to 256 characters from A-Z a-z 0-9 . _ ~ + / = -\n' >&2
    exit 1
  fi
  DASHBOARD_METRICS_MODE=on
else
  DASHBOARD_METRICS_MODE=off
fi
DASHBOARD_METRICS_TOKEN="$METRICS_TOKEN"
export DASHBOARD_METRICS_MODE DASHBOARD_METRICS_TOKEN

TRIMMED="$(trim "${BUNQUEUE_URL:-}")"
case "${BUNQUEUE_URL:-}" in
  *"$NL"*|*"$CR"*) TRIMMED="${BUNQUEUE_URL:-}" ;;
esac
BROKERS_RAW="${DASHBOARD_BROKERS:-}"

if [ -z "$TRIMMED" ]; then
  if [ -n "$(trim "$BROKERS_RAW")" ]; then
    printf 'Error: DASHBOARD_BROKERS needs BUNQUEUE_URL (the default broker, served at /api).\n' >&2
    exit 1
  fi
  exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
fi

BUNQUEUE_URL="$(upstream_url BUNQUEUE_URL "$TRIMMED")" || exit 1
export BUNQUEUE_URL

# Server-managed brokers: DASHBOARD_BROKERS=id=url,... becomes one
# /brokers/<id>/* proxy each, behind the same read-only gate as /api.
case "$BROKERS_RAW" in
  *"$NL"*|*"$CR"*)
    printf 'Error: DASHBOARD_BROKERS must not contain line breaks.\n' >&2
    exit 1
    ;;
esac
ROUTES=""
BROKERS_JSON=""
SEEN=" "
COUNT=0
set -f
OLD_IFS="$IFS"
IFS=','
for ENTRY in $BROKERS_RAW; do
  IFS="$OLD_IFS"
  ENTRY="$(trim "$ENTRY")"
  [ -z "$ENTRY" ] && continue
  ID="$(trim "${ENTRY%%=*}")"
  if [ "$ID" = "$ENTRY" ] || ! printf '%s\n' "$ID" | grep -Eq '^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$'; then
    printf 'Error: Invalid DASHBOARD_BROKERS entry "%s": use id=url with a lowercase id of letters, digits and dashes (at most 32).\n' "$ENTRY" >&2
    exit 1
  fi
  case "$SEEN" in
    *" $ID "*)
      printf 'Error: DASHBOARD_BROKERS lists "%s" twice.\n' "$ID" >&2
      exit 1
      ;;
  esac
  SEEN="$SEEN$ID "
  COUNT=$((COUNT + 1))
  if [ "$COUNT" -gt 32 ]; then
    printf 'Error: DASHBOARD_BROKERS lists more than 32 brokers.\n' >&2
    exit 1
  fi
  URL="$(upstream_url "DASHBOARD_BROKERS URL for $ID" "${ENTRY#*=}")" || exit 1
  ROUTES="${ROUTES}handle_path /brokers/${ID}/* {${NL}import read-only-${DASHBOARD_READ_ONLY_MODE}${NL}import upstream ${URL}${NL}}${NL}"
  BROKERS_JSON="${BROKERS_JSON}${BROKERS_JSON:+,}{\"id\":\"${ID}\",\"baseUrl\":\"/brokers/${ID}\"}"
done
IFS="$OLD_IFS"
set +f
DASHBOARD_BROKER_ROUTES="$ROUTES"

# Restricted connections: with managed brokers or read-only mode the browser
# may only talk to this server (CSP connect-src 'self'), unless allowed.
if [ "$COUNT" -gt 0 ] || [ "$DASHBOARD_READ_ONLY_MODE" = on ]; then
  DIRECT_DEFAULT=off
else
  DIRECT_DEFAULT=on
fi
DIRECT="$(flag DASHBOARD_ALLOW_DIRECT_BROKERS "${DASHBOARD_ALLOW_DIRECT_BROKERS:-}" "$DIRECT_DEFAULT")" || exit 1
if [ "$DIRECT" = on ]; then
  DASHBOARD_CONNECT_MODE=open
  DIRECT_JSON=true
else
  DASHBOARD_CONNECT_MODE=self
  DIRECT_JSON=false
fi
if [ "$DASHBOARD_READ_ONLY_MODE" = on ]; then READ_ONLY_JSON=true; else READ_ONLY_JSON=false; fi
DASHBOARD_CLIENT_CONFIG="{\"ok\":true,\"readOnly\":${READ_ONLY_JSON},\"directBrokers\":${DIRECT_JSON},\"brokers\":[${BROKERS_JSON}]}"
export DASHBOARD_BROKER_ROUTES DASHBOARD_CONNECT_MODE DASHBOARD_CLIENT_CONFIG

exec caddy run --config /etc/caddy/Caddyfile.proxy --adapter caddyfile
