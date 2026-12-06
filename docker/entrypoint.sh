#!/bin/sh
set -eu

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

# Viewer mode: strict boolean, so a typo never leaves a read-only deployment writable.
READ_ONLY="$(printf '%s' "${DASHBOARD_READ_ONLY:-}" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
case "$READ_ONLY" in
  1|true|yes|on) DASHBOARD_READ_ONLY_MODE=on ;;
  ''|0|false|no|off) DASHBOARD_READ_ONLY_MODE=off ;;
  *)
    printf 'Error: Invalid DASHBOARD_READ_ONLY "%s": use 1/true or 0/false.\n' "${DASHBOARD_READ_ONLY:-}" >&2
    exit 1
    ;;
esac
export DASHBOARD_READ_ONLY_MODE

RAW_URL="${BUNQUEUE_URL:-}"
NL='
'
CR="$(printf '\r')"

case "$RAW_URL" in
  *"$NL"*|*"$CR"*)
    printf 'Error: BUNQUEUE_URL must not contain line breaks.\n' >&2
    exit 1
    ;;
esac

TRIMMED="$(printf '%s' "$RAW_URL" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"

if [ -z "$TRIMMED" ]; then
  exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
fi

URL="${TRIMMED%/}"

if ! printf '%s\n' "$URL" | grep -Eq '^https?://([A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$'; then
  printf 'Error: Invalid BUNQUEUE_URL "%s". Expected http(s)://host[:port] with no path or whitespace.\n' "$TRIMMED" >&2
  exit 1
fi

AUTHORITY="${URL#*://}"
HOST_PART="$AUTHORITY"
PORT_PART=""

case "$AUTHORITY" in
  \[*\]:*)
    PORT_PART="${AUTHORITY##*]:}"
    HOST_PART="${AUTHORITY%:*}"
    ;;
  \[*\])
    HOST_PART="$AUTHORITY"
    ;;
  *:*)
    PORT_PART="${AUTHORITY##*:}"
    HOST_PART="${AUTHORITY%:*}"
    ;;
esac

if [ -z "$HOST_PART" ]; then
  printf 'Error: Invalid BUNQUEUE_URL "%s": missing host.\n' "$TRIMMED" >&2
  exit 1
fi

if [ -n "$PORT_PART" ]; then
  PORT_NUM="$(printf '%s' "$PORT_PART" | sed 's/^0*//')"
  if [ -z "$PORT_NUM" ] || [ "$PORT_NUM" -lt 1 ] || [ "$PORT_NUM" -gt 65535 ]; then
    printf 'Error: Invalid BUNQUEUE_URL "%s": port must be between 1 and 65535.\n' "$TRIMMED" >&2
    exit 1
  fi
fi

export BUNQUEUE_URL="$URL"
exec caddy run --config /etc/caddy/Caddyfile.proxy --adapter caddyfile
