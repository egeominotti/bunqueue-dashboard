/**
 * Relay identifier, topic and pattern grammar, mirrored from Bunqueue's
 * `domain/relay/topicMatcher.ts` so the agent refuses what the broker refuses.
 */

export const MAX_RELAY_ID_LENGTH = 256;
export const MAX_RELAY_TOPIC_BYTES = 1024;
export const MAX_RELAY_TOPIC_SEGMENTS = 128;

const WHITESPACE_RE = /\s/;

/** C0 and C1 control characters, the range Bunqueue rejects in ids, topics and patterns. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

/** Exact UTF-8 byte length, counting a lone surrogate as three bytes like the broker. */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/** Namespace, node and endpoint ids: 1-256 characters, not blank, no control characters. */
export function relayIdError(value: unknown, label: string): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.trim().length === 0) {
    return `${label} must be a non-empty string`;
  }
  if (value.length > MAX_RELAY_ID_LENGTH) {
    return `${label} must be at most ${MAX_RELAY_ID_LENGTH} characters`;
  }
  if (hasControlCharacter(value)) return `${label} must not contain control characters`;
  return null;
}

export const isRelayId = (value: unknown): value is string =>
  relayIdError(value, 'id') === null;

/** Subscription patterns: dot segments, `*` for one segment, `>` only as the last segment. */
export function relayPatternError(value: unknown): string | null {
  const shape = segmentsError(value, 'pattern');
  if (shape) return shape;
  const segments = (value as string).split('.');
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (segment === '*') continue;
    if (segment === '>') {
      if (index !== segments.length - 1) return '">" is only allowed as the final pattern segment';
      continue;
    }
    if (segment.includes('*') || segment.includes('>')) {
      return 'pattern wildcards must occupy an entire segment';
    }
  }
  return null;
}

export const isRelayPattern = (value: unknown): value is string =>
  relayPatternError(value) === null;

/** Concrete topics follow the pattern grammar without wildcard characters. */
export function isRelayTopic(value: unknown): value is string {
  if (segmentsError(value, 'topic')) return false;
  return !(value as string).includes('*') && !(value as string).includes('>');
}

function segmentsError(value: unknown, label: string): string | null {
  if (typeof value !== 'string' || value.length === 0) return `${label} must be a non-empty string`;
  if (utf8ByteLength(value) > MAX_RELAY_TOPIC_BYTES) {
    return `${label} must be at most ${MAX_RELAY_TOPIC_BYTES} UTF-8 bytes`;
  }
  if (value.startsWith('.') || value.endsWith('.')) {
    return `${label} must not start or end with "."`;
  }
  if (WHITESPACE_RE.test(value) || hasControlCharacter(value)) {
    return `${label} must not contain whitespace or control characters`;
  }
  const segments = value.split('.');
  if (segments.length > MAX_RELAY_TOPIC_SEGMENTS) {
    return `${label} must have at most ${MAX_RELAY_TOPIC_SEGMENTS} segments`;
  }
  if (segments.some((segment) => segment.length === 0)) {
    return `${label} must not contain empty segments`;
  }
  return null;
}
