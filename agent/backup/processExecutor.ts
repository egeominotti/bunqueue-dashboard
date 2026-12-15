import { fileURLToPath } from 'node:url';
import { isCompiledModule } from '../compiledRuntime';
import type { BackupOperation } from './runner';

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

export interface BackupSpawnSelection {
  compiled: boolean;
  execPath: string | null;
  bunPath: string | null;
  cliPath?: string;
  operation: BackupOperation;
  key?: string;
}

export function backupProcessSpawnArgs(selection: BackupSpawnSelection): string[] {
  const tail = [
    '--json',
    'backup',
    selection.operation,
    ...(selection.operation === 'restore' ? ['--force', '--', selection.key as string] : []),
  ];
  if (selection.compiled) {
    if (!selection.execPath) {
      throw new Error('Compiled executable path is required to run Bunqueue backup commands');
    }
    return [selection.execPath, '--bq-backup', ...tail];
  }
  const bun = selection.bunPath ?? selection.execPath;
  if (!bun) throw new Error('The Bun executable is required to run Bunqueue backup commands');
  return [bun, selection.cliPath ?? bunqueueCliPath(), ...tail];
}

export async function executeBackupProcess(
  environment: Record<string, string>,
  operation: BackupOperation,
  key: string | undefined,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted();
  const compiled = isCompiledModule(import.meta.url);
  const child = Bun.spawn(
    backupProcessSpawnArgs({
      compiled,
      execPath: process.execPath || null,
      bunPath: compiled ? null : Bun.which('bun'),
      operation,
      key,
    }),
    { env: environment, stdout: 'pipe', stderr: 'pipe' }
  );
  const abort = () => child.kill('SIGKILL');
  signal.addEventListener('abort', abort, { once: true });
  try {
    let stdout: string;
    let stderr: string;
    let exitCode: number;
    try {
      [stdout, stderr, exitCode] = await Promise.all([
        readBounded(child.stdout),
        readBounded(child.stderr),
        child.exited,
      ]);
    } catch (error) {
      child.kill('SIGKILL');
      await child.exited;
      throw error;
    }
    if (signal.aborted) throw abortReason(signal);
    const raw = stdout.trim() || stderr.trim();
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(
        exitCode === 0
          ? 'Bunqueue backup command returned malformed JSON'
          : `Bunqueue backup command failed with exit code ${exitCode}`
      );
    }
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function bunqueueCliPath(): string {
  const main = import.meta.resolve('bunqueue');
  return fileURLToPath(new URL('./cli/index.js', main));
}

async function readBounded(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_OUTPUT_BYTES) throw new Error('Bunqueue backup command output exceeded 2 MiB');
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(output);
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('Backup operation cancelled');
}
