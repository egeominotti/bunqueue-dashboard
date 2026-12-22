import { describe, expect, test } from 'bun:test';
import { AuditTrail } from '../agent/governance/auditTrail';
import type { Governance } from '../agent/governance/governance';
import { ProcessManager } from '../agent/manager';
import { createFetchHandler } from '../agent/server';

const ORIGIN = 'http://localhost:5273';
const record = (path: string) => ({
  at: 1,
  surface: 'api' as const,
  method: 'POST',
  path,
  status: 200,
  outcome: 'ok' as const,
  durationMs: 3,
  client: '10.0.0.7',
});
const agentRequest = (path: string, method = 'GET', body?: unknown) =>
  new Request(`http://127.0.0.1:6800${path}`, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('audit trail paging', () => {
  test('filters and pages on request, and counts every retained entry', () => {
    const trail = new AuditTrail({ capacity: 10 });
    for (let index = 1; index <= 7; index++) {
      trail.record({
        ...record(`/queues/q${index}/pause`),
        ...(index % 3 === 0 ? { status: 500, outcome: 'failed' as const } : {}),
      });
    }
    const page = trail.snapshot({ limit: 2, offset: 2 });
    expect(page.entries.map((entry) => entry.seq)).toEqual([5, 4]);
    expect(page.total).toBe(7);
    expect(page.counts).toEqual({ total: 7, ok: 5, failed: 2, blocked: 0 });

    const failed = trail.snapshot({ outcome: 'failed', limit: 1 });
    expect(failed.entries.map((entry) => entry.seq)).toEqual([6]);
    expect(failed.total).toBe(2);
    expect(trail.snapshot({ outcome: 'failed', limit: 1, offset: 1 }).entries[0]?.seq).toBe(3);

    const text = trail.snapshot({ query: ' Q4 ' });
    expect(text.entries.map((entry) => entry.seq)).toEqual([4]);
    expect(text.counts.total).toBe(7);
    expect(trail.snapshot({ offset: 50 })).toMatchObject({ entries: [], total: 7 });
    // `after` still returns only what is newer, for clients that tail the trail.
    expect(trail.snapshot({ after: 5 })).toMatchObject({ total: 2 });
  });

  test('the agent endpoint filters and pages from its query string', async () => {
    const governance: Governance = { readOnly: true, audit: new AuditTrail() };
    const handle = createFetchHandler(new ProcessManager(), {
      allowedOrigins: [ORIGIN],
      governance,
    });
    await handle(agentRequest('/control/config', 'PUT', { httpPort: 7999 }));
    await handle(agentRequest('/control/config', 'PUT', { httpPort: 7998 }));
    const page = await (
      await handle(agentRequest('/audit?limit=1&offset=1&outcome=blocked&q=config'))
    ).json();
    expect(page).toMatchObject({ total: 2, counts: { total: 2, blocked: 2 } });
    expect(page.entries).toHaveLength(1);
    const none = await (await handle(agentRequest('/audit?outcome=nope&q=missing'))).json();
    expect(none).toMatchObject({ total: 0, counts: { total: 2 } });
  });
});
