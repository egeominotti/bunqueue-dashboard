import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

type Env = Record<string, string | undefined>;

/**
 * Where a managed dashboard keeps its settings and database when nothing says
 * otherwise: one folder of the user, so the launch directory does not matter.
 * Files that an earlier version created in the launch directory stay in use.
 */
export function dashboardHomeDefaults(
  env: Env,
  cwd: string = process.cwd()
): { AGENT_CONFIG_PATH?: string; BUNQUEUE_DATA_PATH?: string } {
  const user = env.HOME?.trim() || env.USERPROFILE?.trim();
  if (!user || !isAbsolute(user)) return {};
  const home = join(user, '.bunqueue-dashboard');
  const savedHere = existsSync(resolve(cwd, '.bunqueue-dashboard/config.json'));
  const dataHere = existsSync(resolve(cwd, 'data/bunq.db'));
  return {
    ...(env.AGENT_CONFIG_PATH || savedHere ? {} : { AGENT_CONFIG_PATH: join(home, 'config.json') }),
    ...(env.BUNQUEUE_DATA_PATH || savedHere || dataHere
      ? {}
      : { BUNQUEUE_DATA_PATH: join(home, 'bunqueue.db') }),
  };
}
