import { fileURLToPath } from 'node:url';
import { isCompiledModule } from './compiledRuntime';
import { splitCommandLine } from './manager/commandLine';

/** Default launch command: the Bunqueue release that ships with the dashboard. */
export const BUILTIN_COMMAND = 'builtin';

export interface CliRuntime {
  compiled: boolean;
  execPath: string;
  cliPath?: string;
}

const currentRuntime = (): CliRuntime => ({
  compiled: isCompiledModule(import.meta.url),
  execPath: process.execPath,
});

/**
 * Arguments that run the bundled Bunqueue CLI. A compiled dashboard contains it and
 * re-executes itself, so it needs no Bun; an npm or source install runs the package
 * it already depends on, so it needs no download.
 */
export function bunqueueCliArgv(args: readonly string[], runtime = currentRuntime()): string[] {
  if (!runtime.execPath) throw new Error('The dashboard executable path is required to run Bunqueue');
  if (runtime.compiled) return [runtime.execPath, '--bq-cli', ...args];
  return [runtime.execPath, runtime.cliPath ?? bunqueueCliPath(), ...args];
}

const isBuiltinCommand = (command: string): boolean => command.trim() === BUILTIN_COMMAND;

/** Bunqueue listens on every interface by default; the one we ship stays on this computer. */
export function keepBuiltinLocal(command: string, env: Record<string, string | undefined>): void {
  if (isBuiltinCommand(command)) env.HOST ||= '127.0.0.1';
}

/** Resolve a configured launch command to argv. Only the built-in name is special. */
export function launchArgv(command: string): string[] {
  return isBuiltinCommand(command) ? bunqueueCliArgv(['start']) : splitCommandLine(command);
}

function bunqueueCliPath(): string {
  return fileURLToPath(new URL('./cli/index.js', import.meta.resolve('bunqueue')));
}
