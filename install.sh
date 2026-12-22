#!/bin/sh
set -eu

REPO="egeominotti/bunqueue-dashboard"
DEFAULT_RELEASE_BASE="https://github.com/${REPO}/releases"
RELEASE_BASE="${BUNQUEUE_DASHBOARD_RELEASE_BASE_URL:-$DEFAULT_RELEASE_BASE}"
RELEASE_BASE="${RELEASE_BASE%/}"

VERSION="${BUNQUEUE_DASHBOARD_VERSION:-}"
INSTALL_DIR="${BUNQUEUE_DASHBOARD_INSTALL_DIR:-}"
UNINSTALL=0
MODIFY_PATH=1
START=1
PATH_MARKER="# bunqueue-dashboard"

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

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  BOLD="$(printf '\033[1m')" DIM="$(printf '\033[2m')" GREEN="$(printf '\033[32m')"
  RED="$(printf '\033[31m')" RESET="$(printf '\033[0m')"
else
  BOLD="" DIM="" GREEN="" RED="" RESET=""
fi

die() {
  printf '\n  %sError:%s %s\n\n' "$RED" "$RESET" "$1" >&2
  exit 1
}

say() { printf '  %s\n' "$1"; }
done_step() { printf '  %s✓%s %s\n' "$GREEN" "$RESET" "$1"; }

# Show paths the way people write them.
tidy() {
  case "$1" in
    "$HOME"/*) printf '~%s' "${1#"$HOME"}" ;;
    *) printf '%s' "$1" ;;
  esac
}

usage() {
  cat <<'EOF'
Usage: install.sh [options]

Install bunqueue-dashboard, check its SHA-256, put it on your PATH and open it.
Bunqueue is included. Nothing else is required.

Options:
  --version <tag>   Install a specific release tag (e.g. v1.2.0)
  --dir <path>      Target bin directory (default: ~/.local/bin or /usr/local/bin as root)
  --no-modify-path  Do not add the install directory to your shell profile
  --no-start        Do not open the dashboard when the installation ends
  --uninstall       Remove the program and its PATH line; your data is kept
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
    --no-modify-path)
      MODIFY_PATH=0
      shift
      ;;
    --no-start)
      START=0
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

case "$INSTALL_DIR" in
  /*) ;;
  *) INSTALL_DIR="$(pwd)/${INSTALL_DIR#./}" ;;
esac

TARGET_BIN="${INSTALL_DIR}/bunqueue-dashboard"

FISH_FILE="${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/bunqueue-dashboard.fish"

shell_profile() {
  case "${SHELL:-}" in
    */zsh) printf '%s' "${ZDOTDIR:-$HOME}/.zshrc" ;;
    */fish) printf '%s' "$FISH_FILE" ;;
    */bash)
      # macOS terminals open login shells, which do not read .bashrc.
      if [ "$(uname -s)" = "Darwin" ]; then
        printf '%s' "$HOME/.bash_profile"
      else
        printf '%s' "$HOME/.bashrc"
      fi
      ;;
    *) printf '%s' "$HOME/.profile" ;;
  esac
}

add_to_path() {
  # The folder is written inside double quotes: leave out names the shell would expand.
  case "$INSTALL_DIR" in *[\"\$\`\\]*) return 1 ;; esac
  profile="$(shell_profile)"
  if [ -f "$profile" ] && grep -qF "\"${INSTALL_DIR}" "$profile" && grep -qF "$PATH_MARKER" "$profile"; then
    return 0
  fi
  mkdir -p "$(dirname "$profile")" 2>/dev/null || return 1
  if [ "$profile" = "$FISH_FILE" ]; then
    printf '%s\nfish_add_path "%s"\n' "$PATH_MARKER" "$INSTALL_DIR" >"$profile" 2>/dev/null
  else
    printf '\n%s\nexport PATH="%s:$PATH"\n' "$PATH_MARKER" "$INSTALL_DIR" >>"$profile" 2>/dev/null
  fi
}

# Remove the marker and the line after it. Rewrites the content, so links and modes survive.
remove_from_path() {
  rm -f "$FISH_FILE"
  for profile in "${ZDOTDIR:-$HOME}/.zshrc" "$HOME/.bash_profile" "$HOME/.bashrc" "$HOME/.profile"; do
    [ -f "$profile" ] && grep -qxF "$PATH_MARKER" "$profile" || continue
    kept="$(awk -v marker="$PATH_MARKER" '$0 == marker { skip = 2 } skip > 0 { skip--; next } { print }' "$profile")"
    printf '%s\n' "$kept" >"$profile"
    done_step "Removed the PATH line from $(tidy "$profile")"
  done
}

if [ "$UNINSTALL" -eq 1 ]; then
  if [ -e "$TARGET_BIN" ] || [ -L "$TARGET_BIN" ]; then
    rm -f "$TARGET_BIN"
    done_step "Removed $(tidy "$TARGET_BIN")"
  else
    say "Nothing to remove at $(tidy "$TARGET_BIN")"
  fi
  remove_from_path
  [ ! -d "$HOME/.bunqueue-dashboard" ] || say "Your data is still in ~/.bunqueue-dashboard"
  exit 0
fi

command -v curl >/dev/null 2>&1 || die "curl is required to install bunqueue-dashboard"

CURL_OUTPUT="-sS"

curl_fetch() {
  # The caller picks the output: silent, or a progress bar for the large download.
  if printf '%s\n' "$RELEASE_BASE" | grep -Eq '^http://(127\.0\.0\.1|localhost)(:[0-9]{1,5})?(/|$)' &&
    ! printf '%s' "$RELEASE_BASE" | grep -q '@'; then
    curl -f $CURL_OUTPUT --retry 3 --retry-delay 1 --connect-timeout 15 "$@"
  elif printf '%s\n' "$RELEASE_BASE" | grep -Eq '^https://'; then
    curl --proto '=https' --tlsv1.2 -f $CURL_OUTPUT --retry 3 --retry-delay 1 --connect-timeout 15 "$@"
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

SUMS_TMP="${TMP_DIR}/SHA256SUMS"

printf '\n  %sbunqueue dashboard%s %s%s%s\n\n' "$BOLD" "$RESET" "$DIM" "$TAG" "$RESET"
curl_fetch -L -o "$SUMS_TMP" "${DOWNLOAD_BASE}/SHA256SUMS" || die "Could not download SHA256SUMS for ${TAG}"

published_hash() {
  awk -v target="$1" '
    {
      name = $2
      sub(/^\*/, "", name)
      sub(/\r$/, "", name)
      if (name == target && $1 ~ /^[0-9a-fA-F]+$/ && length($1) == 64) {
        print tolower($1)
        exit
      }
    }
  ' "$SUMS_TMP"
}

can_open_xz() {
  command -v tar >/dev/null 2>&1 || return 1
  command -v xz >/dev/null 2>&1 && return 0
  case "$(tar --version 2>/dev/null)" in *liblzma*) return 0 ;; *) return 1 ;; esac
}

UPGRADE=0
CURRENT=0
if [ -f "$TARGET_BIN" ]; then
  UPGRADE=1
  RAW_HASH="$(published_hash "$ASSET")"
  if [ -n "$RAW_HASH" ] && [ "$(compute_sha256 "$TARGET_BIN")" = "$RAW_HASH" ]; then CURRENT=1; fi
fi

if [ "$CURRENT" -eq 1 ]; then
  done_step "$(tidy "$TARGET_BIN") is already up to date"
else
  # Releases since 1.7.0 also publish each program compressed: under a third of the
  # size as .tar.xz, which macOS opens by itself and Linux only with xz installed.
  EXPECTED_HASH=""
  for EXTENSION in .tar.xz .gz ""; do
    case "$EXTENSION" in
      .tar.xz) can_open_xz || continue ;;
      .gz) command -v gzip >/dev/null 2>&1 || continue ;;
    esac
    FILE="${ASSET}${EXTENSION}"
    EXPECTED_HASH="$(published_hash "$FILE")"
    [ -z "$EXPECTED_HASH" ] || break
  done
  [ -n "$EXPECTED_HASH" ] || die "Asset ${ASSET} not found in SHA256SUMS"

  case "$OS" in darwin) SYSTEM="macOS" ;; *) SYSTEM="Linux" ;; esac
  say "Downloading for ${SYSTEM} ${ARCH}"
  if [ -t 2 ]; then CURL_OUTPUT="--progress-bar"; fi
  curl_fetch -L -o "${TMP_DIR}/${FILE}" "${DOWNLOAD_BASE}/${FILE}" || die "Could not download ${FILE}"

  ACTUAL_HASH="$(compute_sha256 "${TMP_DIR}/${FILE}")"
  if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
    die "SHA-256 checksum mismatch for ${FILE} (expected ${EXPECTED_HASH}, got ${ACTUAL_HASH})"
  fi
  done_step "Checksum verified"

  mkdir -p "$INSTALL_DIR" || die "Cannot create ${INSTALL_DIR}; choose another folder with --dir"
  STAGED_BIN="${INSTALL_DIR}/.bunqueue-dashboard.tmp.$$"
  case "$FILE" in
    *.tar.xz) tar -xJOf "${TMP_DIR}/${FILE}" bunqueue-dashboard >"$STAGED_BIN" ;;
    *.gz) gzip -dc "${TMP_DIR}/${FILE}" >"$STAGED_BIN" ;;
    *) cp "${TMP_DIR}/${FILE}" "$STAGED_BIN" ;;
  esac || die "Cannot write to ${INSTALL_DIR}; choose another folder with --dir"
  chmod 0755 "$STAGED_BIN"
  mv -f "$STAGED_BIN" "$TARGET_BIN"
  STAGED_BIN=""
  done_step "Installed to $(tidy "$TARGET_BIN")"
fi

COMMAND="bunqueue-dashboard"
case ":${PATH:-}:" in
  *":${INSTALL_DIR}:"*) ;;
  *)
    COMMAND="$(tidy "$TARGET_BIN")"
    if [ "$MODIFY_PATH" -eq 1 ] && add_to_path; then
      done_step "Added to PATH in $(tidy "$(shell_profile)"); new terminals will find bunqueue-dashboard"
    else
      printf '\n  Add it to your PATH:\n    export PATH="%s:$PATH"\n' "$INSTALL_DIR"
    fi
    ;;
esac

if [ "$START" -eq 1 ] && [ "$UPGRADE" -eq 0 ] && [ -z "${CI:-}" ] && [ -t 1 ] && (: </dev/tty) 2>/dev/null; then
  printf '\n  Opening the dashboard. Next time run: %sbunqueue-dashboard --open%s\n' "$BOLD" "$RESET"
  cleanup
  exec "$TARGET_BIN" --open </dev/tty
fi

if [ "$UPGRADE" -eq 1 ] && [ "$CURRENT" -eq 0 ]; then
  printf '\n  Restart the dashboard to use %s: %s%s --open%s\n\n' "$TAG" "$BOLD" "$COMMAND" "$RESET"
else
  printf '\n  Start it: %s%s --open%s\n\n' "$BOLD" "$COMMAND" "$RESET"
fi
