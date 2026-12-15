import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { isStreamingProxyRequest } from '../scripts/servePolicy';
import { proxyUpstream } from '../scripts/serveUpstream';
import { useConnectionStore } from '../src/components/dashboard/stores/connectionStore';
import { demoApiResponse } from '../src/lib/demo/api';
import { JobStreamPanel } from '../src/pages/control/job/JobStreamPanel';
import { ensureDom, settle } from './domSetup';

ensureDom();

const originalFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];
const json = (value: unknown, status = 200) => Response.json(value, { status });

beforeEach(() => {
  useConnectionStore.setState({ baseUrl: 'http://bq2932.test', token: 'tok', refreshMs: 60_000 });
});

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
  globalThis.fetch = originalFetch;
  useConnectionStore.setState({ baseUrl: '/api', token: '', agentToken: '', refreshMs: 3000 });
});

describe('Bunqueue 2.9.32 proxy & live job streaming (GET /jobs/:id/stream)', () => {
  test('servePolicy and serveUpstream allow Last-Event-ID and streaming /jobs/:id/stream', async () => {
    const sseReq = new Request('http://localhost:8080/api/jobs/j-1/stream');
    const jsonReq = new Request('http://localhost:8080/api/jobs/j-1/stream?mode=json');
    expect(isStreamingProxyRequest('/api/jobs/j-1/stream', sseReq)).toBe(true);
    expect(isStreamingProxyRequest('/api/jobs/j-1/stream', jsonReq)).toBe(false);

    const optionsReq = new Request('http://localhost:8080/api/jobs/j-1/stream', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:8080' },
    });
    const preflight = await proxyUpstream(
      optionsReq,
      new URL(optionsReq.url),
      undefined,
      true,
      {
        origin: 'http://127.0.0.1:6790',
        label: 'api',
        routePath: '/api/jobs/j-1/stream',
        path: '/jobs/j-1/stream',
      },
      {
        allowedOrigins: ['http://localhost:8080'],
        secure: (res) => res,
      }
    );
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Last-Event-ID');
  });

  test('JobStreamPanel encodes % job IDs, streams SSE with Last-Event-ID, and preserves chunks across jobState completion', async () => {
    let sseLastEventId: string | null = null;
    let snapshotCalls = 0;
    const encoder = new TextEncoder();
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === '/jobs/job-50%25/stream' && url.searchParams.get('mode') === 'json') {
        snapshotCalls += 1;
        return Promise.resolve(
          json({
            ok: true,
            data: {
              chunks:
                snapshotCalls === 1
                  ? [{ seq: 1, event: 'token', data: 'Hello ', timestamp: 1_700_000_000_000 }]
                  : [],
              closed: snapshotCalls > 1,
              state: snapshotCalls === 1 ? 'active' : 'completed',
              truncated: snapshotCalls > 1,
            },
          })
        );
      }
      if (url.pathname === '/jobs/job-50%25/stream') {
        const headers = new Headers(init?.headers);
        sseLastEventId = headers.get('Last-Event-ID');
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(':connected\n\n'));
            controller.enqueue(
              encoder.encode(
                'id: 2\nevent: token\ndata: {"seq":2,"event":"token","data":"world!","timestamp":1700000000100}\n\n'
              )
            );
            controller.enqueue(
              encoder.encode('event: done\ndata: {"jobId":"job-50%","state":"completed"}\n\n')
            );
            controller.close();
          },
        });
        return Promise.resolve(
          new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
        );
      }
      return Promise.resolve(json({ ok: false }, 500));
    }) as typeof fetch;

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanups.push(() => {
      act(() => root.unmount());
      host.remove();
    });
    act(() => root.render(createElement(JobStreamPanel, { jobId: 'job-50%', jobState: 'active' })));

    const loadBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Load stream')
    );
    expect(loadBtn).toBeDefined();
    act(() => loadBtn?.click());
    await settle(40);

    expect(sseLastEventId).toBe('1');
    expect(host.textContent).toContain('Hello ');
    expect(host.textContent).toContain('world!');
    expect(host.textContent).toContain('Stream finished');

    act(() =>
      root.render(createElement(JobStreamPanel, { jobId: 'job-50%', jobState: 'completed' }))
    );
    await settle(30);
    expect(snapshotCalls).toBe(1);
    expect(host.textContent).toContain('Hello ');
    expect(host.textContent).toContain('world!');

    const demoSnapshot = demoApiResponse(
      '/jobs/019f252b-8769-7000-bc44-cfc168232f53/stream',
      'GET',
      '?mode=json'
    ) as {
      ok: boolean;
      data?: { chunks?: unknown[] };
    };
    expect(demoSnapshot.ok).toBe(true);
    expect(Array.isArray(demoSnapshot.data?.chunks)).toBe(true);
  });
});
