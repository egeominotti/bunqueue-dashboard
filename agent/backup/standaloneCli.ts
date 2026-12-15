import { isCompiledModule } from '../compiledRuntime';

/** Execute the pinned Bunqueue CLI inside an isolated `--bq-backup` child process. */
export async function runStandaloneBackupCli(args: readonly string[]): Promise<void> {
  process.argv = [process.argv[0] ?? 'bun', 'bunqueue', ...args];
  const cli = isCompiledModule(import.meta.url)
    ? await import('../../node_modules/bunqueue/dist/cli/index.js')
    : ((await import(
        new URL('./cli/index.js', import.meta.resolve('bunqueue')).href
      )) as typeof import('../../node_modules/bunqueue/dist/cli/index.js'));
  await cli.main();
}
