import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUILTIN_COMMAND,
  bunqueueCliArgv,
  keepBuiltinLocal,
  launchArgv,
} from '../agent/bunqueueCli';
import { ProcessManager } from '../agent/manager';
import type { ServerConfig } from '../agent/manager/types';
import { freePort } from '../scripts/flowRuntimeSupport';
import { ensureLocalBroker } from '../scripts/serveBroker';
import { parseServeCli } from '../scripts/serveCli';
import { dashboardHomeDefaults } from '../scripts/serveHome';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function scratch(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'bq-builtin-'));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function occupied(): Promise<number> {
  const server: Server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  cleanups.push(() => new Promise((done) => server.close(done)));
  return (server.address() as { port: number }).port;
}

describe('built-in Bunqueue command', () => {
  test('runs the bundled Bunqueue: itself when compiled, the installed package otherwise', () => {
    expect(bunqueueCliArgv(['start'], { compiled: true, execPath: '/opt/bqd' })).toEqual([
      '/opt/bqd',
      '--bq-cli',
      'start',
    ]);
    const [bun, cli, action] = bunqueueCliArgv(['start']);
    expect(bun).toBe(process.execPath);
    expect(cli).toEndWith(join('bunqueue', 'dist', 'cli', 'index.js'));
    expect(existsSync(cli!)).toBe(true);
    expect(action).toBe('start');
    expect(() => bunqueueCliArgv(['start'], { compiled: true, execPath: '' })).toThrow(
      'executable'
    );
  });

  test('leaves every other command exactly as configured', () => {
    expect(launchArgv(` ${BUILTIN_COMMAND} `)).toEqual(bunqueueCliArgv(['start']));
    expect(launchArgv('bunx bunqueue@2.9.4 start')).toEqual(['bunx', 'bunqueue@2.9.4', 'start']);
    expect(launchArgv('"/my apps/bun" run main.ts')).toEqual(['/my apps/bun', 'run', 'main.ts']);
  });
});

test('only the built-in Bunqueue is limited to this computer, and HOST still decides', () => {
  const host = (command: string, env: Record<string, string | undefined> = {}) => {
    keepBuiltinLocal(command, env);
    return env.HOST;
  };
  expect(host(BUILTIN_COMMAND)).toBe('127.0.0.1');
  expect(host(BUILTIN_COMMAND, { HOST: '0.0.0.0' })).toBe('0.0.0.0');
  expect(host('bunx bunqueue start')).toBeUndefined();
});

describe('dashboard home', () => {
  test('keeps settings and data in one folder of the user, whatever the launch directory', async () => {
    const cwd = await scratch();
    expect(dashboardHomeDefaults({ HOME: '/home/ada' }, cwd)).toEqual({
      AGENT_CONFIG_PATH: join('/home/ada', '.bunqueue-dashboard', 'config.json'),
      BUNQUEUE_DATA_PATH: join('/home/ada', '.bunqueue-dashboard', 'bunqueue.db'),
    });
    expect(dashboardHomeDefaults({ USERPROFILE: '/users/ada' }, cwd).AGENT_CONFIG_PATH).toStartWith(
      join('/users/ada', '.bunqueue-dashboard')
    );
  });

  test('never moves an existing installation or an explicit path', async () => {
    const cwd = await scratch();
    const env = { HOME: '/home/ada' };
    await mkdir(join(cwd, 'data'));
    await writeFile(join(cwd, 'data', 'bunq.db'), '');
    expect(dashboardHomeDefaults(env, cwd)).toEqual({
      AGENT_CONFIG_PATH: join('/home/ada', '.bunqueue-dashboard', 'config.json'),
    });
    await mkdir(join(cwd, '.bunqueue-dashboard'));
    await writeFile(join(cwd, '.bunqueue-dashboard', 'config.json'), '{}');
    expect(dashboardHomeDefaults(env, cwd)).toEqual({});
    const set = { ...env, AGENT_CONFIG_PATH: '/etc/a.json', BUNQUEUE_DATA_PATH: '/data/b.db' };
    expect(dashboardHomeDefaults(set, await scratch())).toEqual({});
    expect(dashboardHomeDefaults({}, await scratch())).toEqual({});
    expect(dashboardHomeDefaults({ HOME: 'relative' }, await scratch())).toEqual({});
  });
});

describe('starting Bunqueue with the dashboard', () => {
  function manager(config: Partial<ServerConfig>) {
    const instance = new ProcessManager(3_000);
    instance.setConfig({ command: BUILTIN_COMMAND, extraEnv: {}, ...config });
    cleanups.push(() => instance.shutdown());
    return instance;
  }

  test('starts the bundled Bunqueue, waits until it answers, and stays on this computer', async () => {
    const directory = await scratch();
    const [httpPort, tcpPort] = [await freePort(), await freePort()];
    const dataPath = join(directory, 'home', 'bunqueue.db');
    const instance = manager({ httpPort, tcpPort, dataPath });
    const api = `http://localhost:${httpPort}`;
    expect(await ensureLocalBroker({ api, enabled: true, manager: instance })).toEqual({
      state: 'started',
      dataPath,
      tcpPort,
    });
    const health = (await (await fetch(`${api}/health`)).json()) as { ok: boolean };
    expect(health.ok).toBe(true);
    expect(existsSync(dataPath)).toBe(true);
    expect(instance.getLogs().some(({ line }) => line.includes('0.0.0.0'))).toBe(false);
    expect(instance.getLogs().some(({ line }) => line.includes(`127.0.0.1:${tcpPort}`))).toBe(true);
    // A second dashboard finds the running server instead of starting another.
    const second = manager({ httpPort, tcpPort, dataPath });
    expect(await ensureLocalBroker({ api, enabled: true, manager: second })).toEqual({
      state: 'connected',
    });
    expect(second.getStatus().status).toBe('stopped');
  }, 20_000);

  test('does nothing unless asked, for another address, or when a port is taken', async () => {
    const [httpPort, tcpPort] = [await freePort(), await freePort()];
    const idle = manager({ httpPort, tcpPort });
    const api = `http://127.0.0.1:${httpPort}`;
    expect(await ensureLocalBroker({ api, enabled: false, manager: idle })).toEqual({
      state: 'unreachable',
    });
    const elsewhere = `http://127.0.0.1:${await freePort()}`;
    expect(await ensureLocalBroker({ api: elsewhere, enabled: true, manager: idle })).toMatchObject(
      { state: 'unreachable', reason: expect.stringContaining(String(httpPort)) }
    );
    const busy = await occupied();
    const blocked = manager({ httpPort, tcpPort: busy });
    expect(await ensureLocalBroker({ api, enabled: true, manager: blocked })).toEqual({
      state: 'unreachable',
      reason: `port ${busy} is already in use`,
    });
    expect([idle, blocked].map((entry) => entry.getStatus().status)).toEqual([
      'stopped',
      'stopped',
    ]);
  });

  test('reports a Bunqueue that exits during startup instead of waiting', async () => {
    const [httpPort, tcpPort] = [await freePort(), await freePort()];
    const instance = manager({ httpPort, tcpPort, command: `"${process.execPath}" --version` });
    const result = await ensureLocalBroker({
      api: `http://127.0.0.1:${httpPort}`,
      enabled: true,
      manager: instance,
    });
    expect(result).toMatchObject({
      state: 'unreachable',
      reason: expect.stringContaining('stopped'),
    });
  });

  test('parses --start and remembers whether an address was given', () => {
    const parse = (argv: string[], env = {}) => {
      const action = parseServeCli(argv, env);
      if (action.mode !== 'serve') throw new Error(action.mode);
      return action.config;
    };
    expect(parse([])).toMatchObject({ start: false, apiExplicit: false });
    expect(parse(['--start'])).toMatchObject({ start: true, apiExplicit: false });
    expect(parse(['--url', 'http://queue:6790'])).toMatchObject({ apiExplicit: true });
    expect(parse([], { BUNQUEUE_URL: 'http://queue:6790' })).toMatchObject({ apiExplicit: true });
    expect(parseServeCli(['--start', '--attach'], {})).toMatchObject({ mode: 'error' });
    expect(parseServeCli(['--start=yes'], {})).toMatchObject({ mode: 'error' });
  });
});
