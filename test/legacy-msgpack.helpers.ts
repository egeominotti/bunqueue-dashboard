import { createRequire } from 'node:module';

type Options = { structuredClone?: boolean; useRecords?: boolean };

interface LegacyMsgpack {
  Packr: new (options: Options) => { pack(value: unknown): Uint8Array };
  Unpackr: new (options: Options) => { unpack(blob: Uint8Array): unknown };
}

/**
 * The `msgpackr` that Bunqueue 2.9.2 ships: the library that really wrote the old
 * workflow BLOBs. The dashboard itself does not depend on it.
 */
export const { Packr, Unpackr } = createRequire(import.meta.resolve('bunqueue-v2-9-2'))(
  'msgpackr'
) as LegacyMsgpack;
