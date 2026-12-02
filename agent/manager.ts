/** Public compatibility entrypoint for managed bunqueue process supervision. */
export { validateConfigPatch } from './manager/config';
export { ManagedProcessStuckError } from './manager/errors';
export { ProcessManager } from './manager/process';
export {
  managedPostgresNamespace,
  managedPostgresTarget,
  managedStorageMode,
} from './manager/storageMode';
export type {
  DbStats,
  LogLine,
  ServerConfig,
  Status,
  StatusSnapshot,
  TlsReloadResult,
} from './manager/types';
