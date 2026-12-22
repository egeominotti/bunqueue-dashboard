/**
 * Decoder for Workflow structuredClone blobs: the native v1 format of Bunqueue 2.9.28+
 * (`0xd4 0x76 0x01`) and the older `msgpackr` format, which stores objects as records
 * (`0x72` defines a shape, `0x40..0x7f` reuses it) and plain MessagePack maps as Maps.
 */

import {
  type DecoderState,
  decodeBigInt,
  decodeError,
  decodeTimestamp,
  decodeTypedArray,
  resolveRefTarget,
  setSafeOwn,
} from './v1CodecExt';

const V1_TAG_TYPE = 0x76;
const V1_VERSION = 0x01;
const HEADER_LEN = 3;
const MAX_WF_DEPTH = 256;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export function isV1WorkflowBlob(buf: Uint8Array): boolean {
  return (
    buf.byteLength >= HEADER_LEN &&
    buf[0] === 0xd4 &&
    buf[1] === V1_TAG_TYPE &&
    buf[2] === V1_VERSION
  );
}

export function decodeV1WorkflowBlob(buf: Uint8Array): unknown {
  return decodeBlob(buf, HEADER_LEN, null);
}

/** Decode a blob written before Bunqueue 2.9.28 by `msgpackr` with `structuredClone`. */
export function decodeLegacyWorkflowBlob(buf: Uint8Array): unknown {
  return decodeBlob(buf, 0, new Map());
}

function decodeBlob(buf: Uint8Array, start: number, shapes: DecoderState['shapes']): unknown {
  const len = buf.byteLength;
  if (start >= len) throw new Error('Empty workflow MessagePack payload');
  const state: DecoderState = {
    buf,
    view: new DataView(buf.buffer, buf.byteOffset, len),
    end: len,
    shapes,
    refs: null,
    pos: start,
  };
  const result = readVal(state, 0);
  if (state.pos !== len) throw new Error('Trailing bytes after workflow MessagePack payload');
  return result;
}

function req(s: DecoderState, n: number): void {
  if (n > s.end - s.pos) throw new Error('Truncated workflow MessagePack payload');
}

const u8 = (s: DecoderState): number => (req(s, 1), s.buf[s.pos++]!);
function u16(s: DecoderState): number {
  req(s, 2);
  const v = s.view.getUint16(s.pos);
  s.pos += 2;
  return v;
}
function u32(s: DecoderState): number {
  req(s, 4);
  const v = s.view.getUint32(s.pos);
  s.pos += 4;
  return v;
}

function readUtf8(s: DecoderState, len: number): string {
  req(s, len);
  const str = UTF8.decode(s.buf.subarray(s.pos, s.pos + len));
  s.pos += len;
  return str;
}

function readMapEntries(s: DecoderState, count: number, depth: number): Map<unknown, unknown> {
  if (count * 2 > s.end - s.pos || depth >= MAX_WF_DEPTH) throw new Error('Invalid workflow map');
  const map = new Map<unknown, unknown>();
  for (let i = 0; i < count; i++) map.set(readVal(s, depth + 1), readVal(s, depth + 1));
  return map;
}

function readMapAsObject(s: DecoderState, count: number, depth: number): Record<string, unknown> {
  if (count * 2 > s.end - s.pos || depth >= MAX_WF_DEPTH) throw new Error('Invalid workflow object');
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < count; i++) {
    setSafeOwn(obj, String(readVal(s, depth + 1)), readVal(s, depth + 1));
  }
  return obj;
}

function readMap(s: DecoderState, count: number, depth: number): unknown {
  return s.shapes ? readMapEntries(s, count, depth) : readMapAsObject(s, count, depth);
}

function readRecord(s: DecoderState, keys: readonly string[], depth: number): unknown {
  if (keys.length > s.end - s.pos || depth >= MAX_WF_DEPTH) throw new Error('Invalid workflow record');
  const obj: Record<string, unknown> = {};
  for (const key of keys) setSafeOwn(obj, key, readVal(s, depth + 1));
  return obj;
}

/** Ids above 63 take a second byte; the first one alone keeps meaning ids 0 to 63. */
const recordId = (low: number, high: number): number =>
  low < 32 ? -((high << 5) + low) : (high << 5) + low;

function readRecordDefinition(
  s: DecoderState,
  dataPos: number,
  extLen: number,
  depth: number
): unknown {
  if (!s.shapes) throw new Error('Unexpected record definition in v1 blob');
  const low = s.buf[dataPos]! & 0x3f;
  const highByte = extLen >= 2 ? s.buf[dataPos + 1]! : -1;
  const names = readVal(s, depth + 1);
  if (!Array.isArray(names)) throw new Error('Invalid workflow record definition');
  const keys = names.map(String);
  s.shapes.set(highByte < 0 ? low : recordId(low, highByte), { keys, highByte });
  return readRecord(s, keys, depth);
}

/** Bytes `0x40..0x7f`: a known record shape, or a plain integer when none has that id. */
function readRecordOrInt(s: DecoderState, byte: number, depth: number): unknown {
  const shape = s.shapes?.get(byte & 0x3f);
  if (!shape) return byte;
  if (shape.highByte !== 0) return readRecord(s, shape.keys, depth);
  const high = u8(s);
  const resolved = high === 0 ? shape : s.shapes?.get(recordId(byte & 0x3f, high));
  if (!resolved) throw new Error('Unknown workflow record shape');
  return readRecord(s, resolved.keys, depth);
}

function readArray(s: DecoderState, count: number, depth: number): unknown[] {
  if (count > s.end - s.pos || depth >= MAX_WF_DEPTH) throw new Error('Invalid workflow array');
  const arr = new Array<unknown>(count);
  for (let i = 0; i < count; i++) arr[i] = readVal(s, depth + 1);
  return arr;
}

function readExt(s: DecoderState, extLen: number, depth: number): unknown {
  req(s, 1 + extLen);
  const extType = s.buf[s.pos++]!;
  const dataPos = s.pos;
  s.pos += extLen;
  if (extType === 0x00) return undefined;
  if (extType === 0xff) return decodeTimestamp(s.view, dataPos, extLen);
  if (extType === 0x42) return decodeBigInt(s.buf, dataPos, extLen);
  if (extType === 0x74) return decodeTypedArray(s.buf, dataPos, extLen);
  if (extType === 0x70) {
    if (extLen !== 4) throw new Error('Invalid pointer extension');
    const entry = s.refs?.get(s.view.getUint32(dataPos));
    if (!entry) throw new Error('Unknown workflow reference pointer');
    entry.used = true;
    return entry.target;
  }
  if (depth >= MAX_WF_DEPTH) throw new Error('Workflow nesting depth exceeded');
  if (extType === 0x72) return readRecordDefinition(s, dataPos, extLen, depth);
  if (extType === 0x65) return decodeError(readVal(s, depth + 1));
  if (extType === 0x73) {
    const items = readVal(s, depth + 1);
    return new Set(Array.isArray(items) ? items : []);
  }
  if (extType === 0x78) {
    const pair = readVal(s, depth + 1);
    if (!Array.isArray(pair)) throw new Error('Invalid RegExp extension');
    return new RegExp(String(pair[0]), pair[1] !== undefined ? String(pair[1]) : undefined);
  }
  if (extType === 0x6d) {
    const b = u8(s);
    const count =
      b >= 0x80 && b <= 0x8f ? b & 0x0f : b === 0xde ? u16(s) : b === 0xdf ? u32(s) : -1;
    if (count < 0) throw new Error('Invalid Map payload header');
    return readMapEntries(s, count, depth);
  }
  if (extType === 0x69 && extLen === 4) {
    return resolveRefTarget(s, s.view.getUint32(dataPos), () => readVal(s, depth + 1));
  }
  throw new Error(`Unsupported workflow extension 0x${extType.toString(16)}`);
}

function readVal(s: DecoderState, depth: number): unknown {
  const b = u8(s);
  if (b <= 0x7f) return b >= 0x40 ? readRecordOrInt(s, b, depth) : b;
  if (b >= 0xe0) return b - 0x100;
  if (b >= 0xa0 && b <= 0xbf) return readUtf8(s, b & 0x1f);
  if (b >= 0x80 && b <= 0x8f) return readMap(s, b & 0x0f, depth);
  if (b >= 0x90 && b <= 0x9f) return readArray(s, b & 0x0f, depth);
  if (b >= 0xd4 && b <= 0xd8) return readExt(s, 1 << (b - 0xd4), depth);
  if (b === 0xc0) return null;
  if (b === 0xc2) return false;
  if (b === 0xc3) return true;
  if (b === 0xcc) return u8(s);
  if (b === 0xd0) return (req(s, 1), s.view.getInt8(s.pos++));
  if (b === 0xcd) return u16(s);
  if (b === 0xd1) return (req(s, 2), (s.pos += 2), s.view.getInt16(s.pos - 2));
  if (b === 0xce) return u32(s);
  if (b === 0xd2) return (req(s, 4), (s.pos += 4), s.view.getInt32(s.pos - 4));
  if (b === 0xca) return (req(s, 4), (s.pos += 4), s.view.getFloat32(s.pos - 4));
  if (b === 0xcb) return (req(s, 8), (s.pos += 8), s.view.getFloat64(s.pos - 8));
  if (b === 0xcf) return (req(s, 8), (s.pos += 8), s.view.getBigUint64(s.pos - 8));
  if (b === 0xd3) return (req(s, 8), (s.pos += 8), s.view.getBigInt64(s.pos - 8));
  if (b === 0xc4 || b === 0xc5 || b === 0xc6) {
    const len = b === 0xc4 ? u8(s) : b === 0xc5 ? u16(s) : u32(s);
    req(s, len);
    const out = Uint8Array.prototype.slice.call(s.buf, s.pos, s.pos + len);
    s.pos += len;
    return out;
  }
  if (b === 0xc7 || b === 0xc8 || b === 0xc9) {
    return readExt(s, b === 0xc7 ? u8(s) : b === 0xc8 ? u16(s) : u32(s), depth);
  }
  if (b === 0xd9 || b === 0xda || b === 0xdb) {
    return readUtf8(s, b === 0xd9 ? u8(s) : b === 0xda ? u16(s) : u32(s));
  }
  if (b === 0xdc || b === 0xdd) return readArray(s, b === 0xdc ? u16(s) : u32(s), depth);
  if (b === 0xde || b === 0xdf) return readMap(s, b === 0xde ? u16(s) : u32(s), depth);
  throw new Error(`Unsupported workflow opcode 0x${b.toString(16)}`);
}
