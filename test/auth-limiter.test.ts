import { describe, expect, test } from 'bun:test';
import { AuditTrail } from '../agent/governance/auditTrail';
import { AuthLimiter, tooManyAttemptsBody } from '../agent/governance/authLimiter';
import {
  attributeAuditClient,
  type Governance,
  governanceFromEnv,
} from '../agent/governance/governance';
import { ProcessManager } from '../agent/manager';
import { createFetchHandler } from '../agent/server';

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe('AuthLimiter', () => {
  test('locks a client out after too many failures and lets it back after the lockout', () => {
    const time = clock();
    const limiter = new AuthLimiter({ maxFailures: 3, lockoutMs: 10_000, now: time.now });
    for (let i = 0; i < 2; i++) limiter.fail('a');
    expect(limiter.check('a').locked).toBe(false);
    limiter.fail('a');
    expect(limiter.check('a')).toEqual({ locked: true, retryAfterSeconds: 10 });
    expect(limiter.check('b').locked).toBe(false);
    time.advance(4_500);
    expect(limiter.check('a').retryAfterSeconds).toBe(6);
    time.advance(5_500);
    expect(limiter.check('a').locked).toBe(false);
    expect(limiter.stats()).toEqual({ failures: 3, lockouts: 1, lockedClients: 0 });
  });

  test('failures older than the one-minute window do not add up', () => {
    const time = clock();
    const limiter = new AuthLimiter({ maxFailures: 3, now: time.now });
    limiter.fail('a');
    limiter.fail('a');
    time.advance(60_000);
    limiter.fail('a');
    limiter.fail('a');
    expect(limiter.check('a').locked).toBe(false);
  });

  test('a correct token clears the failure streak', () => {
    const limiter = new AuthLimiter({ maxFailures: 2 });
    limiter.fail('a');
    limiter.succeed('a');
    limiter.fail('a');
    expect(limiter.check('a').locked).toBe(false);
  });

  test('maxFailures 0 turns the guard off but keeps counting failures', () => {
    const limiter = new AuthLimiter({ maxFailures: 0 });
    for (let i = 0; i < 50; i++) limiter.fail('a');
    expect(limiter.enabled).toBe(false);
    expect(limiter.check('a').locked).toBe(false);
    expect(limiter.stats().failures).toBe(50);
  });

  test('memory stays bounded when many addresses fail', () => {
    const limiter = new AuthLimiter({ maxFailures: 1, lockoutMs: 60_000 });
    for (let i = 0; i < 10_050; i++) limiter.fail(`198.51.${Math.floor(i / 256)}.${i % 256}`);
    expect(limiter.stats().lockedClients).toBe(10_000);
    // The newest lockouts are the ones kept.
    expect(limiter.check('198.51.39.65').locked).toBe(true);
    expect(limiter.check('198.51.0.0').locked).toBe(false);
  });

  test('expired lockouts are dropped before live ones', () => {
    const time = clock();
    const limiter = new AuthLimiter({ maxFailures: 1, lockoutMs: 1_000, now: time.now });
    for (let i = 0; i < 10_000; i++) limiter.fail(`old-${i}`);
    time.advance(2_000);
    limiter.fail('fresh');
    expect(limiter.check('fresh').locked).toBe(true);
    expect(limiter.stats().lockedClients).toBe(1);
  });

  test('explains the wait in whole minutes', () => {
    expect(tooManyAttemptsBody(30).error).toContain('1 minute.');
    expect(tooManyAttemptsBody(300).error).toContain('5 minutes.');
  });
});

describe('lockout configuration', () => {
  test('reads the limits from the environment', () => {
    const governance = governanceFromEnv({
      DASHBOARD_AUTH_MAX_FAILURES: '4',
      DASHBOARD_AUTH_LOCKOUT_SECONDS: '60',
    });
    expect(governance.authLimiter?.maxFailures).toBe(4);
    expect(governance.authLimiter?.lockoutMs).toBe(60_000);
    expect(governanceFromEnv({}).authLimiter?.maxFailures).toBe(10);
    expect(governanceFromEnv({ DASHBOARD_AUTH_MAX_FAILURES: '0' }).authLimiter?.enabled).toBe(
      false
    );
  });

  test('rejects values outside the supported range', () => {
    expect(() => governanceFromEnv({ DASHBOARD_AUTH_MAX_FAILURES: '-1' })).toThrow(
      'DASHBOARD_AUTH_MAX_FAILURES'
    );
    expect(() => governanceFromEnv({ DASHBOARD_AUTH_LOCKOUT_SECONDS: '5' })).toThrow(
      'DASHBOARD_AUTH_LOCKOUT_SECONDS'
    );
  });
});

describe('control agent token lockout', () => {
  const ORIGIN = 'http://localhost:5273';
  const request = (token: string, client: string) => {
    const req = new Request('http://127.0.0.1:6800/control/status', {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
    });
    attributeAuditClient(req, client);
    return req;
  };

  test('answers 429 with Retry-After once a client keeps guessing, even with the right token', async () => {
    const governance: Governance = {
      readOnly: false,
      audit: new AuditTrail(),
      authLimiter: new AuthLimiter({ maxFailures: 2, lockoutMs: 120_000 }),
    };
    const handle = createFetchHandler(new ProcessManager(), {
      allowedOrigins: [ORIGIN],
      token: 'right-token',
      requireTokenForAll: true,
      governance,
    });
    expect((await handle(request('wrong', '203.0.113.7'))).status).toBe(401);
    expect((await handle(request('wrong', '203.0.113.7'))).status).toBe(401);
    const locked = await handle(request('right-token', '203.0.113.7'));
    expect(locked.status).toBe(429);
    expect(locked.headers.get('Retry-After')).toBe('120');
    expect(await locked.json()).toMatchObject({ ok: false });
    expect((await handle(request('right-token', '203.0.113.8'))).status).toBe(200);
  });
});
