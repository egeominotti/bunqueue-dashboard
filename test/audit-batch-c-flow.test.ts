import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { JobNode } from 'bunqueue/client';
import { mutateFlowJob, readFlow, waitForFlowJob } from '../agent/flow/service';
import { assertFlowBodySize, validateMutationPayload } from '../agent/flow/validation';
import type { ServerConfig } from '../agent/manager';
import { Packr, Unpackr } from './legacy-msgpack.helpers';

const packr = new Packr({ useRecords: false });
const unpackr = new Unpackr({ useRecords: false });

function frame(payload: unknown): Buffer {
  const body = packr.pack(payload);
  const out = Buffer.allocUnsafe(4 + body.length);
  out.writeUInt32BE(body.length, 0);
  body.copy(out, 4);
  return out;
}

function makeConfig(tcpPort: number): ServerConfig {
  return {
    command: 'bunqueue',
    httpPort: 6790,
    tcpPort,
    dataPath: '/tmp/batch-c-flow-unused.db',
    extraEnv: { AUTH_TOKENS: 'flow-token' },
  };
}

describe('Batch C — Flow service & validation fixes (#4, #13)', () => {
  test('4: waitForFlowJob aborts immediately while loadJob is waiting on a stalled TCP connection', async () => {
    let opened!: () => void;
    const connected = new Promise<void>((resolve) => {
      opened = resolve;
    });
    const stalled = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        open() {
          opened();
        },
        data() {},
      },
    });
    const controller = new AbortController();
    try {
      const pending = waitForFlowJob(
        makeConfig(stalled.port),
        { id: 'job-1', queueName: 'orders' },
        30_000,
        controller.signal
      );
      await connected;
      controller.abort(new Error('client cancelled during loadJob'));
      const outcome = await Promise.race([
        pending.then(
          () => 'resolved',
          (err: Error) => err.message
        ),
        Bun.sleep(1000).then(() => 'hung'),
      ]);
      expect(outcome).toBe('client cancelled during loadJob');
    } finally {
      stalled.stop(true);
    }
  });

  test('13a: assertFlowBodySize guards undefined without TypeError and validateMutationPayload returns normalized progress', () => {
    expect(() => assertFlowBodySize(undefined)).not.toThrow();
    expect(() => assertFlowBodySize({ big: 'x'.repeat(1024 * 1024 + 10) })).toThrow(
      'exceeds 1 MiB'
    );
    const wire = validateMutationPayload('updateProgress', { progress: 42, message: 'halfway' });
    expect(wire).toEqual({ progress: 42, message: 'halfway' });
  });

  test('13b: FlowProducer uses poolSize: 1 and updateProgress opens only 1 TCP connection (not 5)', async () => {
    const serviceSource = readFileSync(
      join(import.meta.dir, '..', 'agent', 'flow', 'service.ts'),
      'utf8'
    );
    expect(serviceSource).toMatch(/poolSize:\s*1/);

    let connections = 0;
    const commands: string[] = [];
    const mockBroker = Bun.listen<{ buf: Buffer }>({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        open(socket) {
          connections += 1;
          socket.data = { buf: Buffer.alloc(0) };
        },
        data(socket, chunk) {
          socket.data.buf = Buffer.concat([socket.data.buf, Buffer.from(chunk)]);
          while (socket.data.buf.length >= 4) {
            const len = socket.data.buf.readUInt32BE(0);
            if (socket.data.buf.length < 4 + len) break;
            const msg = unpackr.unpack(socket.data.buf.subarray(4, 4 + len)) as Record<
              string,
              unknown
            >;
            socket.data.buf = socket.data.buf.subarray(4 + len);
            commands.push(String(msg.cmd));
            if (msg.cmd === 'Auth') {
              socket.write(frame({ ok: true, reqId: msg.reqId }));
            } else if (msg.cmd === 'GetJob') {
              socket.write(
                frame({
                  ok: true,
                  reqId: msg.reqId,
                  job: { id: 'j1', name: 'task', queue: 'orders', data: {}, childrenIds: [] },
                })
              );
            } else if (msg.cmd === 'GetState') {
              socket.write(frame({ ok: true, reqId: msg.reqId, state: 'active' }));
            } else if (msg.cmd === 'Progress') {
              socket.write(frame({ ok: true, reqId: msg.reqId }));
            } else {
              socket.write(frame({ ok: true, reqId: msg.reqId }));
            }
          }
        },
      },
    });
    try {
      const cfg = makeConfig(mockBroker.port);
      connections = 0;
      const flow = await readFlow(cfg, { id: 'j1', queueName: 'orders', depth: 0, maxChildren: 0 });
      expect(flow).toMatchObject({ flow: { id: 'j1', state: 'active' } });
      expect(connections).toBe(1);

      connections = 0;
      commands.length = 0;
      const updated = await mutateFlowJob(
        cfg,
        { id: 'j1', queueName: 'orders' },
        'updateProgress',
        {
          progress: 75,
          message: 'processing',
        }
      );
      expect(updated).toEqual({ applied: true });
      expect(connections).toBe(1);
      expect(commands).toContain('GetJob');
      expect(commands).toContain('Progress');
    } finally {
      mockBroker.stop(true);
    }
  });

  test('13c: serializeFlowNode bounds concurrent getState calls to at most 8', async () => {
    const { serializeFlowNode, serializeFlowNodes } = await import('../agent/flow/serialize');
    let active = 0;
    let peak = 0;
    const makeNode = (id: string, children?: JobNode[]): JobNode =>
      ({
        job: {
          id,
          name: `job-${id}`,
          queueName: 'orders',
          getState: async () => {
            active += 1;
            peak = Math.max(peak, active);
            await Bun.sleep(5);
            active -= 1;
            return 'waiting';
          },
        },
        children,
      }) as unknown as JobNode;

    const root = makeNode(
      'root',
      Array.from({ length: 24 }, (_, idx) => makeNode(`child-${idx}`))
    );
    const serialized = await serializeFlowNode(root);
    expect(serialized.id).toBe('root');
    expect(serialized.children).toHaveLength(24);
    expect(peak).toBeLessThanOrEqual(8);
    expect(peak).toBeGreaterThan(1);

    peak = 0;
    const bulk = await serializeFlowNodes(
      Array.from({ length: 16 }, (_, idx) => makeNode(`bulk-${idx}`))
    );
    expect(bulk).toHaveLength(16);
    expect(peak).toBeLessThanOrEqual(8);
  });
});
