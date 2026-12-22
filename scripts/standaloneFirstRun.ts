import { existsSync } from 'node:fs';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { freePort } from './flowRuntimeSupport';
import { waitForPackageResponse } from './validate-package-targets';

type Assert = (condition: unknown, message: string) => asserts condition;

const WORKFLOW = `import { createServer } from 'node:http2';
import { Workflow } from 'bunqueue/workflow';
import { greeting } from './greeting';
export const workflows = [
  new Workflow('first-run').step('greet', async () => ({ text: greeting, http2: typeof createServer })),
];
`;

/**
 * What a new user does with nothing but the program: it starts the Bunqueue it
 * contains, keeps data in the home folder, and runs their own workflow file, which
 * imports a package, a sibling file and a module the dashboard itself never uses.
 */
export async function verifyFirstRun(command: string[], scratch: string, assert: Assert) {
  const home = join(scratch, 'first-run');
  const project = join(home, 'project');
  await mkdir(join(project, 'node_modules'), { recursive: true });
  await symlink(
    resolve(import.meta.dir, '../node_modules/bunqueue'),
    join(project, 'node_modules/bunqueue'),
    'junction'
  );
  await writeFile(join(project, 'greeting.ts'), "export const greeting: string = 'hello';\n");
  await writeFile(join(project, 'flow.ts'), WORKFLOW);

  const [http, tcp, port, agent] = [
    await freePort(),
    await freePort(),
    await freePort(),
    await freePort(),
  ];
  const child = Bun.spawn([...command, '--start'], {
    cwd: home,
    env: {
      PATH: join(scratch, 'empty-bin'),
      SystemRoot: process.env.SystemRoot,
      TEMP: scratch,
      TMPDIR: scratch,
      HOME: home,
      USERPROFILE: home,
      HTTP_PORT: String(http),
      TCP_PORT: String(tcp),
      PORT: String(port),
      AGENT_PORT: String(agent),
      BUNQUEUE_URL: `http://localhost:${http}`,
      BUNQUEUE_WORKFLOW_MODULE: join(project, 'flow.ts'),
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const output = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  const url = `http://127.0.0.1:${port}`;
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`${url}/agent/workflows${path}?target=/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    assert(response.ok, `Workflow ${path} failed: ${await response.clone().text()}`);
  };
  try {
    await waitForPackageResponse(`${url}/`, child);
    // Pages are served before Bunqueue answers, so that a slow start is visible.
    let healthy = false;
    for (let attempt = 0; attempt < 200 && !healthy; attempt++) {
      healthy = (await fetch(`${url}/api/health`)).ok;
      if (!healthy) await Bun.sleep(50);
    }
    assert(healthy, 'The built-in Bunqueue did not start');
    assert(
      existsSync(join(home, '.bunqueue-dashboard/bunqueue.db')),
      'Data was not kept in the home folder'
    );
    await post('/runtime/initialize', {});
    await post('/start', { workflowName: 'first-run', input: {} });
    let state: string | undefined;
    for (let attempt = 0; attempt < 100 && state !== 'completed'; attempt++) {
      const page = (await (await fetch(`${url}/agent/workflows?limit=1`)).json()) as {
        executions?: { state: string }[];
      };
      state = page.executions?.[0]?.state;
      await Bun.sleep(50);
    }
    assert(state === 'completed', `The user workflow ended as ${state}`);
  } catch (error) {
    // SIGTERM, not SIGKILL: the dashboard has to stop the Bunqueue it started.
    child.kill('SIGTERM');
    throw new Error(`${(error as Error).message}\n${(await output).join('\n').slice(-3000)}`);
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    await child.exited;
  }
}
