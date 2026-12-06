/** Own a proxied response after fetch headers settle so shutdown also ends its body. */
export function ownedProxyBody(
  body: ReadableStream<Uint8Array> | null,
  signal: AbortSignal
): ReadableStream<Uint8Array> | null {
  if (!body) return null;
  const reader = body.getReader();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let terminal = false;

  const detach = () => signal.removeEventListener('abort', abort);
  const cancelReader = async (reason: unknown) => {
    try {
      await reader.cancel(reason);
    } catch {
      // Cancellation is best-effort; the owned outbound stream still terminates.
    }
  };
  const abort = () => {
    if (terminal) return;
    terminal = true;
    detach();
    try {
      controller?.close();
    } catch {
      // A concurrent consumer cancellation may already have closed the stream.
    }
    void cancelReader(signal.reason);
  };

  return new ReadableStream<Uint8Array>({
    start(nextController) {
      controller = nextController;
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    },
    async pull(nextController) {
      try {
        const chunk = await reader.read();
        if (terminal) return;
        if (chunk.done) {
          terminal = true;
          detach();
          nextController.close();
        } else {
          nextController.enqueue(chunk.value);
        }
      } catch (error) {
        if (terminal) return;
        terminal = true;
        detach();
        nextController.error(error);
      }
    },
    async cancel(reason) {
      if (terminal) return;
      terminal = true;
      detach();
      await cancelReader(reason);
    },
  });
}
