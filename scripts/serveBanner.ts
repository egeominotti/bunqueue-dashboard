import type { LocalBroker } from './serveBroker';

export interface InteractiveBannerInfo {
  version: string;
  dashboardUrl: string;
  apiUrl: string;
  broker: LocalBroker;
  /** False when Bunqueue runs elsewhere and the dashboard must not start it. */
  managed: boolean;
  portFallbackFrom?: number;
  warnings: string[];
  color: boolean;
  home?: string;
}

/** What someone who just ran the command needs: where to click, and what is running. */
export function formatInteractiveBanner(info: InteractiveBannerInfo): string {
  const paint = (code: number, text: string) =>
    info.color ? `\u001b[${code}m${text}\u001b[0m` : text;
  const row = (label: string, value: string) => `  ${paint(2, label.padEnd(12))}${value}`;
  const { broker } = info;
  const portNote = info.portFallbackFrom ? ` (port ${info.portFallbackFrom} was busy)` : '';

  const lines = [
    '',
    `  ${paint(1, 'bunqueue dashboard')} ${paint(2, `v${info.version}`)}`,
    '',
    row('Open', `${paint(36, info.dashboardUrl)}${portNote}`),
  ];
  if (broker.state === 'started') {
    lines.push(
      row('Bunqueue', `${paint(32, 'running')} at ${info.apiUrl}`),
      row('Workers', `127.0.0.1:${broker.tcpPort}`),
      row('Data', shortenHome(broker.dataPath, info.home))
    );
  } else if (broker.state === 'connected') {
    lines.push(row('Bunqueue', `${paint(32, 'connected')} to ${info.apiUrl}`));
  } else {
    const state = info.managed
      ? `${paint(33, 'not running')}${broker.reason ? `: ${broker.reason}` : ''}`
      : `${paint(33, 'not reachable')} at ${info.apiUrl}`;
    lines.push(row('Bunqueue', state));
    if (info.managed) lines.push(row('', 'Start it from the dashboard, or pass --url <address>'));
  }
  for (const warning of info.warnings) lines.push(row('Warning', paint(33, warning)));
  const stops = broker.state === 'started' ? 'stops the dashboard and Bunqueue' : 'stops the dashboard';
  lines.push('', `  ${paint(2, `Ctrl+C ${stops}.`)}`, '');
  return lines.join('\n');
}

function shortenHome(path: string, home?: string): string {
  return home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
