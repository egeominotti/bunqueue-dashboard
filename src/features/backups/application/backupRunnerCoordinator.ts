export interface BackupRunnerCoordinator {
  run<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T>;
}

/** FIFO admission for Bunqueue's process-wide, single-operation backup runner. */
export function createBackupRunnerCoordinator(): BackupRunnerCoordinator {
  let tail = Promise.resolve();
  return {
    async run<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      signal?.throwIfAborted();
      const predecessor = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      if (signal) {
        let onAbort: (() => void) | undefined;
        try {
          await Promise.race([
            predecessor,
            new Promise<never>((_, reject) => {
              onAbort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
              if (signal.aborted) onAbort();
              else signal.addEventListener('abort', onAbort, { once: true });
            }),
          ]);
        } catch (error) {
          // Wait for predecessor before releasing our slot so FIFO ordering holds for successors.
          void predecessor.finally(release);
          throw error;
        } finally {
          if (onAbort) signal.removeEventListener('abort', onAbort);
        }
      } else {
        await predecessor;
      }
      try {
        signal?.throwIfAborted();
        return await operation();
      } finally {
        release();
      }
    },
  };
}
