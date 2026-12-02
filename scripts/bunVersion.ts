export const REQUIRED_BUN_VERSION = '1.4.5';
export const MIN_BUN_VERSION = '1.4.0';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:\+[0-9A-Za-z.-]+)?$/;

function parseStableSemver(version: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const MIN_TUPLE = parseStableSemver(MIN_BUN_VERSION)!;

export function isSupportedBunVersion(version = Bun.version): boolean {
  const parsed = parseStableSemver(version);
  if (!parsed) return false;
  if (parsed[0] !== MIN_TUPLE[0]) return parsed[0] > MIN_TUPLE[0];
  if (parsed[1] !== MIN_TUPLE[1]) return parsed[1] > MIN_TUPLE[1];
  return parsed[2] >= MIN_TUPLE[2];
}

export function assertSupportedBunVersion(version = Bun.version): void {
  if (!isSupportedBunVersion(version)) {
    throw new Error(
      `bunqueue-dashboard requires Bun >= ${MIN_BUN_VERSION}; received ${version}. ` +
        'Upgrade Bun from https://bun.sh or use a prebuilt standalone binary.'
    );
  }
}

export function assertRequiredBunVersion(version = Bun.version): void {
  if (version !== REQUIRED_BUN_VERSION) {
    throw new Error(
      `bunqueue-dashboard requires Bun ${REQUIRED_BUN_VERSION}; received ${version}. ` +
        'Install the version pinned in .bun-version.'
    );
  }
}
