import { stat } from 'node:fs/promises';
import type { DbStats } from './types';

/** Stat a SQLite database plus its WAL/SHM sidecars atomically (no exists/stat TOCTOU). */
export async function databaseStats(path: string): Promise<DbStats> {
  const one = async (file: string): Promise<{ size: number; mtimeMs: number | null }> => {
    try {
      const info = await stat(file);
      return { size: info.size, mtimeMs: Math.trunc(info.mtimeMs) };
    } catch {
      return { size: 0, mtimeMs: null };
    }
  };
  const [main, wal, shm] = await Promise.all([
    one(path),
    one(`${path}-wal`),
    one(`${path}-shm`),
  ]);
  return {
    path,
    exists: main.mtimeMs !== null,
    size: main.size,
    walSize: wal.size,
    shmSize: shm.size,
    totalSize: main.size + wal.size + shm.size,
    mtimeMs: main.mtimeMs,
    lastWriteMs:
      main.mtimeMs !== null && wal.mtimeMs !== null && wal.size > 0
        ? Math.max(main.mtimeMs, wal.mtimeMs)
        : main.mtimeMs,
  };
}
