import { executeBackupProcess } from './processExecutor';
import { validateBackupResult } from './resultValidation';
import type { BackupWorkerReply, BackupWorkerRequest } from './workerProtocol';

declare const self: Worker;

self.onmessage = async ({ data }: MessageEvent<BackupWorkerRequest>) => {
  let reply: BackupWorkerReply;
  try {
    if (data.operation === 'restore' && !data.key) {
      throw new Error('Backup key is required for restore');
    }
    const raw = await executeBackupProcess(
      process.env as Record<string, string>,
      data.operation,
      data.key,
      new AbortController().signal
    );
    reply = { ok: true, result: validateBackupResult(raw, data.operation) };
  } catch (error) {
    reply = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};
