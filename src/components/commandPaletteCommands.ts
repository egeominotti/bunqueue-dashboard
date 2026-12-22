import type { ConnectionProfile } from '@/components/dashboard/stores/connectionStore';
import { type Theme, THEMES, useThemeStore } from '@/components/dashboard/stores/themeStore';
import { NAV, type NavItem } from '@/components/layout/navigation';

export interface PaletteCommand {
  id: string;
  label: string;
  hint: string;
  keywords?: string;
  run: () => void;
}

const DOCS_URL = 'https://egeominotti.github.io/bunqueue-dashboard/docs/';

const ROUTE_KEYWORDS: Record<string, string> = {
  '/': 'home dashboard summary status overview',
  '/fleet': 'cluster nodes postgres multi-node profiles',
  '/queues': 'list backlog waiting active',
  '/jobs': 'tasks items inspect filter queue',
  '/search': 'find lookup query payload id custom',
  '/failures': 'errors exceptions crashes stacktrace',
  '/dlq': 'dlq dead letter failed retry poison',
  '/cron': 'schedule recurring timer repeat',
  '/workflows': 'saga orchestration steps pipelines',
  '/flows': 'dag parent child dependencies tree',
  '/workflows/executions': 'runs instances history workflow',
  '/workflows/waiting': 'signals sleep paused workflow',
  '/workflows/compensation': 'rollback undo recovery saga',
  '/workflows/archive': 'audit completed history workflow',
  '/metrics': 'throughput latency charts stats rate',
  '/metrics/history': 'timeseries historical trends retention',
  '/monitoring': 'prometheus alertmanager scrape grafana',
  '/workers': 'consumers concurrency heartbeats active',
  '/logs': 'events stream sse activity live',
  '/audit': 'audit trail history who changed compliance governance read-only',
  '/alerts': 'rules notifications threshold webhook slack',
  '/server': 'start stop restart process logs agent',
  '/add-job': 'enqueue push create dispatch new',
  '/jobs/bulk-add': 'batch import multiple enqueue',
  '/job': 'inspect detail lookup payload trace',
  '/queue-control': 'pause resume drain obliterate rate limit',
  '/dlq-control': 'retry purge dead letter bulk',
  '/webhooks': 'callbacks http hooks notify',
  '/diagnostics': 'health gc heap ping memory debug',
  '/benchmark': 'load stress performance perf throughput',
  '/database': 'sql sqlite query table schema rows',
  '/mcp': 'ai claude cursor tools server model context',
  '/usage': 'storage disk memory quotas',
  '/s3': 'backup restore snapshot bucket cloud',
  '/settings': 'config token auth connection profile theme',
};

export function commandShortcutHint(): string {
  if (typeof navigator === 'undefined') return 'Ctrl+K';
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? nav.platform ?? nav.userAgent ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

export function buildPaletteCommands({
  navigate,
  theme,
  setTheme = (next) => useThemeStore.getState().setTheme(next),
  profiles,
  activeProfileId,
  activateProfile,
}: {
  navigate: (to: string) => void;
  theme: Theme;
  setTheme?: (theme: Theme) => void;
  profiles: ConnectionProfile[];
  activeProfileId: string;
  activateProfile: (id: string) => boolean;
}): PaletteCommand[] {
  const page = (item: NavItem, hint: string): PaletteCommand => ({
    id: `nav:${item.to}`,
    label: item.label,
    hint,
    keywords: ROUTE_KEYWORDS[item.to],
    run: () => navigate(item.to),
  });
  const nav = NAV.flatMap((entry) => [
    page(entry, 'Page'),
    ...(entry.pages ?? []).map((item) => page(item, entry.label)),
  ]);

  const nodes: PaletteCommand[] =
    profiles.length > 1
      ? profiles.map((profile) => ({
          id: `node:${profile.id}`,
          label: `Switch node: ${profile.name}`,
          hint: profile.id === activeProfileId ? 'Active' : 'Node',
          keywords: `switch node profile cluster connection ${profile.baseUrl}`,
          run: () => {
            activateProfile(profile.id);
          },
        }))
      : [];

  const themes: PaletteCommand[] = THEMES.map((option) => ({
    id: `theme:${option.id}`,
    label: `Theme: ${option.label}`,
    hint: option.id === theme ? 'Active' : 'Theme',
    keywords: `appearance mode color scheme cyber dark light ${option.description}`,
    run: () => setTheme(option.id),
  }));

  const actions: PaletteCommand[] = [
    ...themes,
    {
      id: 'act:docs',
      label: 'Open documentation',
      hint: 'Action',
      keywords: 'help guide reference manual',
      run: () => window.open(DOCS_URL, '_blank', 'noopener'),
    },
  ];

  return [...nav, ...nodes, ...actions];
}

export function filterPaletteCommands(
  commands: PaletteCommand[],
  query: string,
  navigate: (to: string) => void
): PaletteCommand[] {
  const q = query.trim();
  if (!q) return commands;
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = commands.filter((command) => {
    const haystack = `${command.label} ${command.hint} ${command.keywords ?? ''}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
  const encoded = encodeURIComponent(q);
  const smartJumps: PaletteCommand[] = [
    {
      id: 'jump:job',
      label: `Inspect job "${q}"`,
      hint: 'Jump',
      run: () => navigate(`/job?id=${encoded}`),
    },
    {
      id: 'jump:custom',
      label: `Inspect custom ID "${q}"`,
      hint: 'Jump',
      run: () => navigate(`/job?custom=${encoded}`),
    },
    {
      id: 'jump:queue',
      label: `Open queue "${q}"`,
      hint: 'Jump',
      run: () => navigate(`/queues/${encoded}`),
    },
    {
      id: 'jump:search',
      label: `Global search for "${q}"`,
      hint: 'Search',
      run: () => navigate(`/search?text=${encoded}`),
    },
  ];
  return [...matched, ...smartJumps];
}
