import { describe, expect, test } from 'bun:test';
import { decodeWorkflowValue } from '../agent/workflow/codec';
import { decodeLegacyWorkflowBlob } from '../agent/workflow/v1Codec';
import pkg from '../package.json';
import { Packr, Unpackr } from './legacy-msgpack.helpers';

// msgpackr wrote every workflow BLOB before Bunqueue 2.9.28. It is a test
// dependency only: the reference our own decoder must agree with.
const reference = new Unpackr({ structuredClone: true });
const pack = (value: unknown) => new Uint8Array(new Packr({ structuredClone: true }).pack(value));

function expectSame(value: unknown): void {
  const blob = pack(value);
  const decoded = decodeLegacyWorkflowBlob(blob);
  expect(decoded).toStrictEqual(reference.unpack(blob));
  expect(decoded).toEqual(value);
}

/** Deterministic value generator: a failure names the seed that reproduces it. */
function generator(seed: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  const int = (max: number) => Math.floor(next() * max);
  const leaf = (): unknown => {
    const leaves: (() => unknown)[] = [
      () => null,
      () => undefined,
      () => next() > 0.5,
      () => int(128),
      () => -int(5_000_000_000),
      () => int(5_000_000_000),
      () => next() * 1e9,
      () => 'è'.repeat(int(40)),
      () => 'x'.repeat(int(400)),
      () => new Date(int(2_000_000_000) * 1000),
      () => BigInt(int(1_000_000)) ** 5n,
      () => new Uint8Array([int(256), int(256)]),
      () => new Float64Array([next(), next()]),
    ];
    return leaves[int(leaves.length)]!();
  };
  const value = (depth: number): unknown => {
    if (depth === 0) return leaf();
    const size = int(6);
    const items = () => Array.from({ length: size }, () => value(depth - 1));
    const kind = int(6);
    if (kind === 0) return items();
    if (kind === 1) return new Map(items().map((item, i) => [`k${i}`, item]));
    if (kind === 2) return new Set(Array.from({ length: size }, (_, i) => `s${i}`));
    if (kind === 3) return leaf();
    return Object.fromEntries(items().map((item, i) => [`f${int(60)}_${i}`, item]));
  };
  return value;
}

describe('workflow BLOBs written before Bunqueue 2.9.28', () => {
  test('are decoded without a runtime dependency besides bunqueue', () => {
    expect(Object.keys(pkg.dependencies)).toEqual(['bunqueue']);
  });

  test('keep records, reused shapes and more shapes than one byte can index', () => {
    expectSame({ id: 1, nested: { id: 2, tags: ['a', 'b'] } });
    expectSame([{ a: 1, b: 2 }, { a: 3, b: 4 }, { b: 5 }, { a: 6, b: 7 }]);
    const many = Array.from({ length: 300 }, (_, i) => ({ [`key${i}`]: i, shared: true }));
    expectSame([...many, ...many]);
  });

  test('keep maps, sets, errors, expressions and binary values', () => {
    expectSame(
      new Map<unknown, unknown>([
        ['a', 1],
        [2, new Map([['b', { c: 3 }]])],
      ])
    );
    expectSame({ set: new Set([1, 'two', null]), bytes: new Uint8Array(70_000), re: /^a+$/gi });
    const blob = pack({ failure: new TypeError('bad token') });
    const { failure } = decodeLegacyWorkflowBlob(blob) as { failure: Error };
    expect(failure).toBeInstanceOf(TypeError);
    expect(failure.message).toBe('bad token');
  });

  test('keep shared and cyclic references', () => {
    const shared = { id: 'ord_1' };
    const cyclic: Record<string, unknown> = { first: shared, second: shared, list: [shared] };
    cyclic.self = cyclic;
    const map = new Map<string, unknown>();
    map.set('self', map);
    cyclic.map = map;
    const value = decodeLegacyWorkflowBlob(pack(cyclic)) as Record<string, unknown>;
    expect(value.self).toBe(value);
    expect(value.second).toBe(value.first);
    expect((value.list as unknown[])[0]).toBe(value.first);
    expect((value.map as Map<string, unknown>).get('self')).toBe(value.map);
  });

  test('agree with msgpackr on generated values', () => {
    for (let seed = 1; seed <= 2_000; seed++) {
      const blob = pack({ seed, value: generator(seed)(4) });
      expect({ seed, value: decodeLegacyWorkflowBlob(blob) }).toStrictEqual({
        seed,
        value: reference.unpack(blob),
      });
    }
  });

  test('refuse truncated, trailing and hostile payloads instead of guessing', () => {
    const blob = pack({ id: 1, name: 'order', items: [{ sku: 'a' }] });
    for (let end = 0; end < blob.length; end++) {
      expect(() => decodeWorkflowValue(blob.subarray(0, end), 4096, 'input')).toThrow(
        'Could not decode workflow input'
      );
    }
    expect(() => decodeLegacyWorkflowBlob(new Uint8Array([...blob, 0]))).toThrow('Trailing bytes');
    // An array header that announces four billion items in a five byte payload.
    expect(() => decodeLegacyWorkflowBlob(new Uint8Array([0xdd, 255, 255, 255, 255]))).toThrow();
    const deep = new Uint8Array(4_000).fill(0x91);
    expect(() => decodeLegacyWorkflowBlob(deep)).toThrow();
    const proto = pack(JSON.parse('{"__proto__":{"admin":true},"id":1}'));
    decodeLegacyWorkflowBlob(proto);
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });
});
