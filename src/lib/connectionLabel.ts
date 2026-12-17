/**
 * Human label for where the browser sends Bunqueue HTTP requests.
 *
 * A relative base URL (`/api`, or `/internal/queue/api` under a base path) goes through the
 * dashboard's own proxy, so the label names that proxy on the current host instead of guessing
 * the upstream broker port, which the browser cannot see.
 */
export function connectionHostLabel(
  baseUrl: string,
  host: string = globalThis.location?.host ?? ''
): string {
  if (baseUrl.startsWith('/')) return host ? `${host}${baseUrl}` : baseUrl;
  return baseUrl.replace(/^https?:\/\//, '');
}
