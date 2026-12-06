import { describe, expect, test } from 'bun:test';
import { auditOutcome, describeAuditAction, isMutatingRequest } from '../shared/governancePolicy';

describe('governance policy: what counts as a change', () => {
  test('safe methods never mutate', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get']) {
      expect(isMutatingRequest('api', method, '/queues/orders/pause')).toBe(false);
      expect(isMutatingRequest('agent', method, '/control/stop')).toBe(false);
    }
  });

  test('state-changing verbs mutate on both surfaces', () => {
    expect(isMutatingRequest('api', 'POST', '/queues/orders/pause')).toBe(true);
    expect(isMutatingRequest('api', 'PUT', '/queues/orders/concurrency')).toBe(true);
    expect(isMutatingRequest('api', 'DELETE', '/jobs/abc')).toBe(true);
    expect(isMutatingRequest('api', 'PATCH', '/anything')).toBe(true);
    expect(isMutatingRequest('agent', 'POST', '/control/stop')).toBe(true);
    expect(isMutatingRequest('agent', 'PUT', '/control/config')).toBe(true);
  });

  test('read-only POST endpoints stay available', () => {
    expect(isMutatingRequest('api', 'POST', '/jobs/abc/wait')).toBe(false);
    expect(isMutatingRequest('agent', 'POST', '/db/query')).toBe(false);
    expect(isMutatingRequest('agent', 'POST', '/flows/results')).toBe(false);
    // Same path on the other surface is not exempt.
    expect(isMutatingRequest('api', 'POST', '/db/query')).toBe(true);
    expect(isMutatingRequest('agent', 'POST', '/jobs/abc/wait')).toBe(true);
  });

  test('audit outcome follows the status, blocked wins', () => {
    expect(auditOutcome(200)).toBe('ok');
    expect(auditOutcome(302)).toBe('ok');
    expect(auditOutcome(409)).toBe('failed');
    expect(auditOutcome(502)).toBe('failed');
    expect(auditOutcome(403, true)).toBe('blocked');
  });
});

describe('governance policy: human audit descriptions', () => {
  test.each([
    ['api', 'POST', '/queues/orders/pause', 'Pause queue', 'orders'],
    ['api', 'POST', '/queues/video%20jobs/obliterate', 'Obliterate queue', 'video jobs'],
    ['api', 'POST', '/queues/orders/jobs', 'Add job', 'orders'],
    ['api', 'POST', '/queues/orders/jobs/bulk', 'Add jobs in bulk', 'orders'],
    ['api', 'DELETE', '/queues/orders/rate-limit', 'Clear rate limit', 'orders'],
    ['api', 'PUT', '/queues/orders/rate-limit', 'Set rate limit', 'orders'],
    ['api', 'POST', '/jobs/01a2-ff/move-to-wait', 'Retry job', '01a2-ff'],
    ['api', 'DELETE', '/jobs/01a2-ff', 'Cancel job', '01a2-ff'],
    ['api', 'DELETE', '/jobs/01a2-ff/logs', 'Clear job logs', '01a2-ff'],
    ['api', 'DELETE', '/crons/nightly', 'Delete cron', 'nightly'],
    ['agent', 'POST', '/control/restart', 'Restart server', undefined],
    ['agent', 'PUT', '/control/config', 'Update server configuration', undefined],
    ['agent', 'POST', '/workflows/exec-1/signal', 'Signal workflow', 'exec-1'],
    ['agent', 'POST', '/flows/jobs/job-9/changeDelay', 'Flow job changeDelay', 'job-9'],
    ['agent', 'POST', '/queue-operations/orders/groups/pause', 'Queue groups pause', 'orders'],
  ] as const)('%s %s %s', (surface, method, path, action, target) => {
    expect(describeAuditAction(surface, method, path)).toEqual(
      target === undefined ? { action } : { action, target }
    );
  });

  test('unknown routes and method mismatches fall back to the raw request', () => {
    expect(describeAuditAction('api', 'POST', '/brand/new')).toEqual({
      action: 'POST /api/brand/new',
    });
    expect(describeAuditAction('agent', 'GET', '/control/stop')).toEqual({
      action: 'GET /agent/control/stop',
    });
  });

  test('a malformed percent-encoding keeps the raw segment', () => {
    expect(describeAuditAction('api', 'POST', '/queues/%E0%A4%A/pause').target).toBe('%E0%A4%A');
  });
});
