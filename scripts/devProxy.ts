/** The parts of Node's proxied request that the dev proxy hook needs. */
interface UpstreamRequest {
  removeHeader(name: string): void;
}
interface IncomingRequest {
  headers: { origin?: string; host?: string };
}

/**
 * Vite's `/api` proxy rewrites Host, so Bunqueue sees the dev page's Origin as
 * cross-origin and refuses every change. Drop it for the page this dev server
 * serves; any other Origin stays, and Bunqueue decides.
 */
export function forwardDevProxyOrigin(upstream: UpstreamRequest, incoming: IncomingRequest): void {
  const { origin, host } = incoming.headers;
  if (!origin || !host) return;
  if (origin === `http://${host}` || origin === `https://${host}`) upstream.removeHeader('origin');
}
