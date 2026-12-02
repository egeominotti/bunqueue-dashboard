import type { BackupOperation } from './runner';
import type { BackupWorkerRequest } from './workerProtocol';

export function executeBackupWorker(
  workerUrl: string,
  environment: Record<string, string>,
  operation: BackupOperation,
  key: string | undefined,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, { type: 'module', env: environment });
    let settled = false;
    const finish = (operation: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      worker.terminate();
      operation();
    };
    const abort = () =>
      finish(() =>
        reject(
          signal.reason instanceof Error ? signal.reason : new Error('Backup operation cancelled')
        )
      );
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data === null || typeof data !== 'object') {
        finish(() => reject(new Error('Embedded backup worker returned a malformed reply')));
        return;
      }
      const reply = data as { ok?: unknown; result?: unknown; error?: unknown };
      if (reply.ok === true) finish(() => resolve(reply.result));
      else {
        finish(() =>
          reject(
            new Error(
              typeof reply.error === 'string' && reply.error
                ? reply.error
                : 'Embedded backup worker returned a malformed reply'
            )
          )
        );
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => reject(new Error(event.message || 'Embedded backup worker failed')));
    };
    worker.addEventListener?.('messageerror', () => {
      finish(() => reject(new Error('Embedded backup worker returned an unreadable reply')));
    });
    worker.addEventListener?.('close', () => {
      finish(() => reject(new Error('Embedded backup worker exited unexpectedly')));
    });
    const request: BackupWorkerRequest = { operation, key };
    try {
      worker.postMessage(request);
    } catch (error) {
      finish(() =>
        reject(error instanceof Error ? error : new Error('Failed to post backup worker request'))
      );
    }
  });
}
