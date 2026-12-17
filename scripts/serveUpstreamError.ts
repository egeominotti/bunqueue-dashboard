import { safeErrorMessage } from '../agent/errorMessage';

const CAUSE_BY_CODE: Record<string, string> = {
  ECONNREFUSED: 'connection refused',
  ConnectionRefused: 'connection refused',
  ENOTFOUND: 'host not found',
  EAI_AGAIN: 'host not found',
  ECONNRESET: 'connection reset',
  ConnectionClosed: 'connection reset',
  ETIMEDOUT: 'timed out',
  EHOSTUNREACH: 'host unreachable',
  ENETUNREACH: 'network unreachable',
};

const TLS_CODE = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|TLS|SSL/i;
/** Bun appends this question to every connect failure; it adds nothing to the cause. */
const RUNTIME_HINT = /\.?\s*Is the computer able to access the url\?\s*$/i;

function errorCode(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object') return undefined;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

function errorName(error: unknown): string | undefined {
  try {
    return error instanceof Error ? error.name : undefined;
  } catch {
    return undefined;
  }
}

/** Short, human cause of a failed fetch to Bunqueue, such as `connection refused`. */
export function upstreamFailureCause(error: unknown): string {
  const code = errorCode(error);
  if (code && Object.hasOwn(CAUSE_BY_CODE, code)) return CAUSE_BY_CODE[code];
  if (code && TLS_CODE.test(code)) return `TLS certificate rejected (${code})`;
  if (errorName(error) === 'TimeoutError') return 'timed out';
  const message = safeErrorMessage(error)
    .replace(/^[A-Z][A-Z_]+:\s*/, '')
    .replace(RUNTIME_HINT, '')
    .trim();
  return message || 'unknown error';
}

/**
 * The `error` of the `502` the dashboard returns when Bunqueue does not answer.
 * Every page shows it as is, so it names the address and one plain cause.
 */
export function describeUpstreamFailure(origin: string, error: unknown): string {
  return `bunqueue unreachable at ${origin} (${upstreamFailureCause(error)})`;
}
