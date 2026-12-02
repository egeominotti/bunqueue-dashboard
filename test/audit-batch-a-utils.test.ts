import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { api } from '../src/lib/api';
import { getDbExportAtTarget } from '../src/lib/bq/database';
import { encodedBulkJobRequest } from '../src/lib/bq/jobPayload';
import {
  captureAgentRequestTarget,
  captureServerRequestTarget,
  call,
} from '../src/lib/bq/transport';
import { demoApiResponse } from '../src/lib/demo/api';
import { downloadJson, toCsv } from '../src/lib/exportFile';
import { formatBytes, formatMs, formatNumber, jobDuration } from '../src/lib/format';
import { parseFrame, streamEvents } from '../src/lib/sse';
import { assertCronCreateResponse } from '../src/pages/control/cron/model';
import { ensureDom } from './domSetup';

const realFetch = globalThis.fetch;

beforeEach(() => {
  ensureDom();
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentBaseUrl: 'http://agent' });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  useConnectionStore.setState({
    baseUrl: '/api',
    token: '',
    agentBaseUrl: 'http://localhost:6800',
    agentToken: '',
  });
});

describe('Batch A — SSE, exportFile, format, transport, jobPayload & demo fixes', () => {
  test('sse parseFrame strips CR and streamEvents splits mixed \\n\\r\\n and \\r\\r frames', async () => {
    const parsed = parseFrame('event: job:completed\r\ndata: {"jobId":"7"}');
    expect(parsed).toEqual({ id: undefined, event: 'job:completed', data: { jobId: '7' } });

    const runStream = async (chunks: string[]) => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          for (const chunk of chunks) c.enqueue(encoder.encode(chunk));
          c.close();
        },
      });
      globalThis.fetch = (() =>
        Promise.resolve(
          new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
        )) as typeof fetch;
      const ids: string[] = [];
      await streamEvents(
        '/events',
        (f) => ids.push((f.data as { jobId: string }).jobId),
        new AbortController().signal
      );
      return ids;
    };

    expect(await runStream(['data: {"jobId":"1"}\n\r\ndata: {"jobId":"2"}\n\n'])).toEqual([
      '1',
      '2',
    ]);
    expect(await runStream(['data: {"jobId":"a"}\r', '\rdata: {"jobId":"b"}\r\r'])).toEqual([
      'a',
      'b',
    ]);
  });

  test('exportFile guards leading newline/space formula injection, bigint/circular values, and undefined JSON', async () => {
    expect(toCsv([{ a: '\n=CMD()' }, { a: ' =CMD()' }, { a: -5n }], ['a'])).toBe(
      'a\n"\'\n=CMD()"\n\' =CMD()\n-5'
    );

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => toCsv([{ a: circular }], ['a'])).not.toThrow();

    const files: Blob[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = window.HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => {
      files.push(blob as Blob);
      return 'blob:undef-test';
    };
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = () => {};
    try {
      downloadJson('empty', undefined);
      expect(await files[0].text()).toBe('null');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      window.HTMLAnchorElement.prototype.click = origClick;
    }
  });

  test('format edge cases: negative bytes, Infinity jobDuration, -0 number, 9.96ms', () => {
    expect(formatBytes(-2048)).toBe('—');
    expect(formatBytes(-0.1)).toBe('—');
    expect(jobDuration(0, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(formatNumber(-0)).toBe('0');
    expect(formatMs(9.96)).toBe('10ms');
  });

  test('transport distinguishes caller AbortSignal.timeout, normalizes profile targets, and handles empty db error', async () => {
    // Caller-owned AbortSignal.timeout should NOT be turned into internal "Request timed out" BqError
    const callerSignal = AbortSignal.timeout(1);
    await new Promise((r) => setTimeout(r, 10));
    globalThis.fetch = ((_u: RequestInfo | URL, init?: RequestInit) => {
      const err = new DOMException('caller timed out', 'TimeoutError');
      if (init?.signal?.aborted) return Promise.reject(err);
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;

    await expect(call('/api', '/ping', {}, { signal: callerSignal })).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    await expect(api.overview(callerSignal)).rejects.toMatchObject({ name: 'TimeoutError' });

    const captured = captureServerRequestTarget({
      id: 'p1',
      name: 'Node',
      baseUrl: 'https://srv.example///',
      agentBaseUrl: 'http://agent',
      token: '   ',
      agentToken: '',
    });
    expect(captured.baseUrl).toBe('https://srv.example');

    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: '' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      )) as typeof fetch;
    await expect(
      getDbExportAtTarget(captureAgentRequestTarget(), { table: 'jobs', dir: 'asc' })
    ).rejects.toThrow('HTTP 500');
  });

  test('encodedBulkJobRequest fast-paths plain/repeated jobs while still rejecting getter/toJSON traps', () => {
    const repeated = { name: 'bench', data: { seq: 1 } };
    const batch = Array.from({ length: 100 }, () => repeated);
    const encoded = encodedBulkJobRequest(batch);
    expect(JSON.parse(encoded).jobs).toHaveLength(100);

    const trap = {
      data: {},
      toJSON: () => ({ data: { __parentId: 'spoofed' } }),
    } as unknown as import('../src/lib/bq').BulkJobBody;
    expect(() => encodedBulkJobRequest([trap])).toThrow('flow metadata');
  });

  test('demo API returns valid cron create, opaque job IDs, consistent retagged jobs, and empty bulk ids', () => {
    const cronRes = demoApiResponse('/crons', 'POST', '', {
      name: 'nightly-sync',
      queue: 'emails',
      schedule: '0 0 * * *',
    });
    expect(() =>
      assertCronCreateResponse(cronRes, { name: 'nightly-sync', queue: 'emails', data: {} })
    ).not.toThrow();

    expect(demoApiResponse('/queues/emails/jobs/bulk', 'POST', '', { jobs: [] })).toMatchObject({
      ok: true,
      ids: [],
    });
    expect(demoApiResponse('/queues/emails/promote-jobs', 'POST', '')).toMatchObject({
      ok: true,
      count: 0,
    });

    // Opaque job IDs with '%' must not throw URIError or decode %20
    expect(() => demoApiResponse('/jobs/100%done', 'GET', '')).not.toThrow();
    const pctJob = demoApiResponse('/jobs/job%20name', 'GET', '') as {
      ok: boolean;
      job: { id: string };
    };
    expect(pctJob.job.id).toBe('job%20name');

    // Filtered jobs/list IDs must round-trip cleanly to /jobs/:id
    const listed = demoApiResponse('/queues/reports/jobs/list', 'GET', '?states=completed') as {
      jobs: Array<{ id: string; queue: string; state: string }>;
    };
    expect(listed.jobs.length).toBeGreaterThan(0);
    const first = listed.jobs[0]!;
    const fetched = demoApiResponse(`/jobs/${first.id}`, 'GET', '') as {
      job: { id: string; queue: string; state: string };
    };
    expect(fetched.job.id).toBe(first.id);
    expect(fetched.job.queue).toBe('reports');
    expect(fetched.job.state).toBe('completed');
  });
});
