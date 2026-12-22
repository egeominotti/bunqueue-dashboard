/**
 * Extension decoders and cyclic/shared reference resolution for Bunqueue workflow blobs.
 */

const MAX_EXT_BIGINT_BYTES = 64;

const ERROR_CTORS: Record<string, ErrorConstructor | undefined> = {
  Error,
  EvalError,
  RangeError,
  ReferenceError,
  SyntaxError,
  TypeError,
  URIError,
};

const TYPED_ARRAY_NAMES = [
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
] as const;

export interface RefEntry {
  target: unknown;
  used: boolean;
}

/** Field names of one record shape. `highByte` tells one byte ids from two byte ids. */
export interface RecordShape {
  readonly keys: readonly string[];
  readonly highByte: number;
}

export interface DecoderState {
  readonly buf: Uint8Array;
  readonly view: DataView;
  readonly end: number;
  /** Record shapes seen so far in a pre-2.9.28 blob; null for a native v1 blob. */
  readonly shapes: Map<number, RecordShape> | null;
  refs: Map<number, RefEntry> | null;
  pos: number;
}

export function setSafeOwn(obj: Record<string, unknown>, key: string, val: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(obj, '__proto__', {
      value: val,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  } else {
    obj[key] = val;
  }
}

function allocateRefPlaceholder(s: DecoderState): unknown {
  if (s.pos >= s.end) return {};
  const next = s.buf[s.pos]!;
  if ((next >= 0x90 && next <= 0x9f) || next === 0xdc || next === 0xdd) return [];
  if (s.shapes && ((next >= 0x80 && next <= 0x8f) || next === 0xde || next === 0xdf)) {
    return new Map();
  }
  if (next >= 0xd4 && next <= 0xd8 && s.pos + 1 < s.end) {
    const ext = s.buf[s.pos + 1]!;
    if (ext === 0x6d) return new Map();
    if (ext === 0x73) return new Set();
    if (ext === 0x65) return new Error();
  }
  return {};
}

export function resolveRefTarget(s: DecoderState, id: number, readNext: () => unknown): unknown {
  const refs = (s.refs ??= new Map());
  const placeholder = allocateRefPlaceholder(s);
  const entry: RefEntry = { target: placeholder, used: false };
  refs.set(id, entry);
  const actual = readNext();
  if (!entry.used) {
    entry.target = actual;
    return actual;
  }
  if (Array.isArray(placeholder) && Array.isArray(actual)) {
    for (const item of actual) placeholder.push(item);
    return placeholder;
  }
  if (placeholder instanceof Map && actual instanceof Map) {
    for (const [k, v] of actual) placeholder.set(k, v);
    return placeholder;
  }
  if (placeholder instanceof Set && actual instanceof Set) {
    for (const v of actual) placeholder.add(v);
    return placeholder;
  }
  if (placeholder instanceof Error && actual instanceof Error) {
    placeholder.name = actual.name;
    placeholder.message = actual.message;
    if (actual.cause !== undefined) placeholder.cause = actual.cause;
    if (actual.stack !== undefined) placeholder.stack = actual.stack;
    return placeholder;
  }
  if (placeholder && typeof placeholder === 'object' && actual && typeof actual === 'object') {
    const targetObj = placeholder as Record<string, unknown>;
    for (const key of Object.keys(actual)) {
      setSafeOwn(targetObj, key, (actual as Record<string, unknown>)[key]);
    }
    return placeholder;
  }
  return actual;
}

export function decodeTimestamp(view: DataView, pos: number, len: number): Date {
  if (len === 4) return new Date(view.getUint32(pos) * 1000);
  if (len === 8) {
    const hi = view.getUint32(pos);
    const lo = view.getUint32(pos + 4);
    return new Date(((hi & 0x03) * 0x100000000 + lo) * 1000 + (hi >>> 2) / 1_000_000);
  }
  if (len === 12) {
    return new Date(Number(view.getBigInt64(pos + 4)) * 1000 + view.getUint32(pos) / 1_000_000);
  }
  return new Date(Number.NaN);
}

export function decodeBigInt(buf: Uint8Array, pos: number, len: number): bigint {
  if (len === 0 || len > MAX_EXT_BIGINT_BYTES) throw new Error('Invalid BigInt extension size');
  const first = buf[pos]!;
  let result = BigInt(first & 0x80 ? first - 0x100 : first);
  for (let i = 1; i < len; i++) result = (result << 8n) | BigInt(buf[pos + i]!);
  return result;
}

export function decodeError(data: unknown): Error {
  if (!Array.isArray(data)) return new Error(String(data));
  const name = typeof data[0] === 'string' ? data[0] : 'Error';
  const message = data[1] !== undefined ? String(data[1]) : '';
  const opts = data[2] !== undefined ? { cause: data[2] } : undefined;
  const Ctor = Object.hasOwn(ERROR_CTORS, name) ? ERROR_CTORS[name] : undefined;
  if (Ctor) return opts ? new Ctor(message, opts) : new Ctor(message);
  const err = opts ? new Error(message, opts) : new Error(message);
  err.name = name;
  return err;
}

export function decodeTypedArray(buf: Uint8Array, pos: number, len: number): unknown {
  if (len < 1) throw new Error('Truncated typed array extension');
  const code = buf[pos]!;
  const copy = Uint8Array.prototype.slice.call(buf, pos + 1, pos + len);
  if (code === 16) return copy.buffer;
  if (code === 17) return new DataView(copy.buffer);
  const name = TYPED_ARRAY_NAMES[code];
  const Ctor = name
    ? ((globalThis as Record<string, unknown>)[name] as
        | (new (b: ArrayBufferLike) => ArrayBufferView)
        | undefined)
    : undefined;
  if (typeof Ctor !== 'function') throw new Error(`Unknown typed array code ${code}`);
  return new Ctor(copy.buffer);
}
