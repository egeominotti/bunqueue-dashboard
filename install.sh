#!/bin/sh
set -eu

REPO="egeominotti/bunqueue-dashboard"
DEFAULT_RELEASE_BASE="https://github.com/${REPO}/releases"
RELEASE_BASE="${BUNQUEUE_DASHBOARD_RELEASE_BASE_URL:-$DEFAULT_RELEASE_BASE}"
RELEASE_BASE="${RELEASE_BASE%/}"

VERSION="${BUNQUEUE_DASHBOARD_VERSION:-}"
INSTALL_DIR="${BUNQUEUE_DASHBOARD_INSTALL_DIR:-}"
UNINSTALL=0

TMP_DIR=""
STAGED_BIN=""

cleanup() {
  if [ -n "$STAGED_BIN" ] && [ -e "$STAGED_BIN" ]; then
    rm -f "$STAGED_BIN"
  fi
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}

trap cleanup EXIT HUP INT TERM

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Usage: install.sh [options]

Install a SHA-256 verified standalone bunqueue-dashboard binary.

Options:
  --version <tag>   Install a specific release tag (e.g. v1.2.0)
  --dir <path>      Target bin directory (default: ~/.local/bin or /usr/local/bin as root)
  --uninstall       Remove bunqueue-dashboard from the install directory
  -h, --help        Show this help message

Environment variables:
  BUNQUEUE_DASHBOARD_VERSION      Override release tag
  BUNQUEUE_DASHBOARD_INSTALL_DIR  Override install directory
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --version)
      [ "$#" -ge 2 ] || die "--version requires a value"
      VERSION="$2"
      shift 2
      ;;
    --version=*)
      VERSION="${1#--version=}"
      [ -n "$VERSION" ] || die "--version requires a value"
      shift
      ;;
    --dir)
      [ "$#" -ge 2 ] || die "--dir requires a value"
      INSTALL_DIR="$2"
      shift 2
      ;;
    --dir=*)
      INSTALL_DIR="${1#--dir=}"
      [ -n "$INSTALL_DIR" ] || die "--dir requires a value"
      shift
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "Unknown option: $1 (run with --help)"
      ;;
  esac
done

if [ -z "$INSTALL_DIR" ]; then
  if [ "$(id -u)" -eq 0 ]; then
    INSTALL_DIR="/usr/local/bin"
  else
    INSTALL_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
  fi
fi

TARGET_BIN="${INSTALL_DIR}/bunqueue-dashboard"

if [ "$UNINSTALL" -eq 1 ]; then
  if [ -e "$TARGET_BIN" ] || [ -L "$TARGET_BIN" ]; then
    rm -f "$TARGET_BIN"
    printf 'Removed %s\n' "$TARGET_BIN"
  else
    printf 'Nothing to remove at %s\n' "$TARGET_BIN"
  fi
  exit 0
fi

command -v curl >/dev/null 2>&1 || die "curl is required to install bunqueue-dashboard"

curl_fetch() {
  if printf '%s\n' "$RELEASE_BASE" | grep -Eq '^http://(127\.0\.0\.1|localhost)(:[0-9]{1,5})?(/|$)' &&
    ! printf '%s' "$RELEASE_BASE" | grep -q '@'; then
    curl -fsS --retry 3 --retry-delay 1 --connect-timeout 15 "$@"
  elif printf '%s\n' "$RELEASE_BASE" | grep -Eq '^https://'; then
    curl --proto '=https' --tlsv1.2 -fsS --retry 3 --retry-delay 1 --connect-timeout 15 "$@"
  else
    die "Release base URL must use https:// (got: $RELEASE_BASE)"
  fi
}

detect_os() {
  case "$(uname -s)" in
    Linux) printf 'linux' ;;
    Darwin) printf 'darwin' ;;
    *) die "Unsupported operating system: $(uname -s). Supported: Linux, macOS (use install.ps1 on Windows)." ;;
  esac
}

detect_arch() {
  os="$1"
  arch="$(uname -m)"
  if [ "$os" = "darwin" ] && [ "$arch" = "x86_64" ]; then
    if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || printf '0')" = "1" ]; then
      arch="arm64"
    fi
  fi
  case "$arch" in
    x86_64|amd64) printf 'x64' ;;
    aarch64|arm64) printf 'arm64' ;;
    *) die "Unsupported CPU architecture: ${arch}. Supported: x64, arm64." ;;
  esac
}

validate_tag() {
  tag="$1"
  nl='
'
  cr="$(printf '\r')"
  case "$tag" in
    *"$nl"*|*"$cr"*)
      die "Invalid release tag: ${tag}"
      ;;
  esac
  if ! printf '%s\n' "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z._-]+)?$'; then
    die "Invalid release tag: ${tag}"
  fi
}

resolve_latest_tag() {
  location="$(curl_fetch -I "${RELEASE_BASE}/latest" | awk 'tolower($1) == "location:" { sub(/\r$/, "", $2); print $2; exit }')"
  [ -n "$location" ] || die "Could not resolve latest release tag from ${RELEASE_BASE}/latest"
  case "$location" in
    */releases/tag/*)
      tag="${location##*/releases/tag/}"
      tag="${tag%%\?*}"
      tag="${tag%%#*}"
      ;;
    *)
      die "Unexpected release redirect location for tag: ${location}"
      ;;
  esac
  validate_tag "$tag"
  printf '%s' "$tag"
}

compute_sha256() {
  file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{ print tolower($1) }'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{ print tolower($1) }'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$file" | awk '{ print tolower($NF) }'
  else
    die "No SHA-256 verification tool found (install sha256sum, shasum, or openssl)"
  fi
}

OS="$(detect_os)"
ARCH="$(detect_arch "$OS")"

if [ -n "$VERSION" ]; then
  case "$VERSION" in
    v*) TAG="$VERSION" ;;
    *) TAG="v${VERSION}" ;;
  esac
  validate_tag "$TAG"
else
  TAG="$(resolve_latest_tag)"
fi

ASSET="bunqueue-dashboard-${TAG}-${OS}-${ARCH}"
DOWNLOAD_BASE="${RELEASE_BASE}/download/${TAG}"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bunqueue-dashboard-install.XXXXXX")"

BIN_TMP="${TMP_DIR}/${ASSET}"
SUMS_TMP="${TMP_DIR}/SHA256SUMS"

printf 'Downloading %s (%s)...\n' "$ASSET" "$TAG"
curl_fetch -L -o "$BIN_TMP" "${DOWNLOAD_BASE}/${ASSET}"
curl_fetch -L -o "$SUMS_TMP" "${DOWNLOAD_BASE}/SHA256SUMS"

EXPECTED_HASH="$(awk -v target="$ASSET" '
  {
    name = $2
    sub(/^\*/, "", name)
    sub(/\r$/, "", name)
    if (name == target && $1 ~ /^[0-9a-fA-F]+$/ && length($1) == 64) {
      print tolower($1)
      exit
    }
  }
' "$SUMS_TMP")"

[ -n "$EXPECTED_HASH" ] || die "Asset ${ASSET} not found in SHA256SUMS"

ACTUAL_HASH="$(compute_sha256 "$BIN_TMP")"
if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
  die "SHA-256 checksum mismatch for ${ASSET} (expected ${EXPECTED_HASH}, got ${ACTUAL_HASH})"
fi

mkdir -p "$INSTALL_DIR"
STAGED_BIN="${INSTALL_DIR}/.bunqueue-dashboard.tmp.$$"
cp "$BIN_TMP" "$STAGED_BIN"
chmod 0755 "$STAGED_BIN"
mv -f "$STAGED_BIN" "$TARGET_BIN"
STAGED_BIN=""

printf 'Installed bunqueue-dashboard %s to %s\n' "$TAG" "$TARGET_BIN"

case ":${PATH:-}:" in
  *":${INSTALL_DIR}:"*)
    printf 'Run: bunqueue-dashboard --open\n'
    ;;
  *)
    printf '\nAdd %s to your PATH:\n  export PATH="%s:$PATH"\n\nThen run:\n  bunqueue-dashboard --open\n' "$INSTALL_DIR" "$INSTALL_DIR"
    ;;
esac
