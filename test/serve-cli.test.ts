import { describe, expect, test } from 'bun:test';
import pkg from '../package.json';
import { normalizeApiOrigin, parseServeCli, SERVE_HELP_TEXT } from '../scripts/serveCli';

describe('serveCli', () => {
  test('resolves defaults when argv and env are empty', () => {
    expect(parseServeCli([], {})).toEqual({
      mode: 'serve',
      config: {
        port: 8080,
        portExplicit: false,
        host: '127.0.0.1',
        api: 'http://localhost:6790',
        apiExplicit: false,
        agentPort: 6800,
        agentPortExplicit: false,
        basePath: '',
        attach: false,
        start: false,
        openBrowser: false,
      },
    });
  });

  test('detects internal --bq-db-read worker mode', () => {
    expect(parseServeCli(['--bq-db-read'], {})).toEqual({ mode: 'db-read' });
  });

  test.each(['-h', '--help'])('returns help text for %s', (flag) => {
    const result = parseServeCli([flag], {});
    expect(result).toEqual({ mode: 'help', exitCode: 0, text: SERVE_HELP_TEXT });
    for (const token of [
      '--port',
      '--host',
      '--url',
      '--attach',
      '--open',
      '--base-path',
      '--agent-port',
      '--version',
    ]) {
      expect(SERVE_HELP_TEXT).toContain(token);
    }
  });

  test.each(['-v', '--version'])('returns package version for %s', (flag) => {
    expect(parseServeCli([flag], {})).toEqual({
      mode: 'version',
      exitCode: 0,
      text: `bunqueue-dashboard ${pkg.version}`,
    });
  });

  test('parses space-separated CLI flags', () => {
    expect(
      parseServeCli(
        [
          '-p',
          '9090',
          '-u',
          'https://q.example.com/',
          '--host',
          '0.0.0.0',
          '--agent-port',
          '6900',
          '--base-path',
          '/ops',
          '--attach',
          '-o',
        ],
        {}
      )
    ).toEqual({
      mode: 'serve',
      config: {
        port: 9090,
        portExplicit: true,
        host: '0.0.0.0',
        api: 'https://q.example.com',
        apiExplicit: true,
        agentPort: 6900,
        agentPortExplicit: true,
        basePath: '/ops',
        attach: true,
        start: false,
        openBrowser: true,
      },
    });
  });

  test('parses = flag syntax and strips repeated trailing slashes from URL', () => {
    expect(
      parseServeCli(
        [
          '--port=9090',
          '--url=http://127.0.0.1:6790///',
          '--host=::1',
          '--agent-port=6901',
          '--base-path=/ops/',
          '--open',
        ],
        {}
      )
    ).toEqual({
      mode: 'serve',
      config: {
        port: 9090,
        portExplicit: true,
        host: '::1',
        api: 'http://127.0.0.1:6790',
        apiExplicit: true,
        agentPort: 6901,
        agentPortExplicit: true,
        basePath: '/ops',
        attach: false,
        start: false,
        openBrowser: true,
      },
    });
  });

  test('reads env vars and lets CLI flags override them', () => {
    const env = {
      PORT: '7000',
      BIND_ADDR: '127.0.0.2',
      BUNQUEUE_URL: 'http://127.0.0.1:6791/',
      AGENT_PORT: '6801',
      BASE_PATH: '/internal/queue',
      BUNQUEUE_MANAGED: '0',
    };
    expect(parseServeCli([], env)).toEqual({
      mode: 'serve',
      config: {
        port: 7000,
        portExplicit: true,
        host: '127.0.0.2',
        api: 'http://127.0.0.1:6791',
        apiExplicit: true,
        agentPort: 6801,
        agentPortExplicit: true,
        basePath: '/internal/queue',
        attach: true,
        start: false,
        openBrowser: false,
      },
    });

    expect(
      parseServeCli(['--port', '7777', '--host', 'localhost', '--url', 'https://bq.internal'], env)
    ).toMatchObject({
      mode: 'serve',
      config: {
        port: 7777,
        portExplicit: true,
        host: 'localhost',
        api: 'https://bq.internal',
        apiExplicit: true,
        attach: true,
        start: false,
      },
    });
  });

  test('preserves sub-path on valid API URLs while stripping trailing slashes', () => {
    expect(normalizeApiOrigin('https://broker.example.com/prefix///')).toBe(
      'https://broker.example.com/prefix'
    );
  });

  test.each([
    [['--wat'], 'unknown option'],
    [['start'], 'unexpected argument'],
    [['--', 'extra'], 'unexpected argument'],
    [['--port'], 'requires a value'],
    [['--port', ''], 'requires a value'],
    [['--agent-port', ''], 'requires a value'],
    [['--port', '0'], 'port'],
    [['--port', '65536'], 'port'],
    [['--port', 'abc'], 'port'],
    [['--port', '80.5'], 'port'],
    [['--agent-port', '70000'], 'port'],
    [['--host', 'bad host'], 'host'],
    [['--host', 'http://127.0.0.1'], 'host'],
    [['--host', '127.0.0.1:8080'], 'host'],
    [['--host', 'localhost/path'], 'host'],
    [['--url', 'ftp://host:6790'], 'http'],
    [['--url', 'javascript:alert(1)'], 'http'],
    [['--url', 'not-a-url'], 'invalid'],
    [['--url', 'http://user:pass@host:6790'], 'credentials'],
    [['--url', 'http://127.0.0.1:6790/?token=abc'], 'query'],
    [['--url', 'http://127.0.0.1:6790/#frag'], 'fragment'],
    [['--base-path', '../escape'], 'BASE_PATH'],
    [['--base-path', 'no-leading-slash'], 'BASE_PATH'],
  ])('returns exit code 2 for invalid argv %p', (argv, expectedSubstring) => {
    const result = parseServeCli(argv, {});
    expect(result.mode).toBe('error');
    if (result.mode === 'error') {
      expect(result.exitCode).toBe(2);
      expect(result.message.toLowerCase()).toContain(expectedSubstring.toLowerCase());
    }
  });

  test('rejects invalid PORT env var with exit code 2', () => {
    const result = parseServeCli([], { PORT: 'not-a-port' });
    expect(result.mode).toBe('error');
    if (result.mode === 'error') {
      expect(result.exitCode).toBe(2);
      expect(result.message).toContain('PORT');
    }
  });
});
