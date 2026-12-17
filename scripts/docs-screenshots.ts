#!/usr/bin/env bun
/// <reference lib="dom" />
/**
 * Capture the screenshots used by the docs from the real dashboard.
 *
 * The dashboard runs in demo mode (`?demo`), so every screen shows the bundled
 * sample data and never a real broker's queues or payloads. Demo-only chrome (the
 * DEMO chip and the install call-to-action) is hidden, so each image shows what a
 * normal install looks like.
 *
 *   bun start                      # in another terminal: serves the app on :5273
 *   bun run docs:screenshots       # writes docs/screenshots/*.png and light/*.png
 *
 * Pass another origin as the first argument to capture from a different build, and a
 * comma-separated list of screen names as the second to capture only those.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const ORIGIN = (process.argv[2] ?? 'http://localhost:5273').replace(/\/$/, '');
const ONLY = process.argv[3]?.split(',').filter(Boolean);
const wanted = (name: string) => !ONLY || ONLY.includes(name);
const OUT = join(import.meta.dir, '..', 'docs', 'screenshots');
const VIEWPORT = { width: 1280, height: 800 };
const SAMPLE_JOB = '019f252b-8716-7000-bbec-d8c65e09f340';
/** Screens that fill in over time (the live event stream) get a longer settle time, in ms. */
const SETTLE: Record<string, number> = { logs: 7000, 'classic-logs': 7000, overview: 3000, metrics: 4000 };

/** File name (without extension) and the route it shows. */
const SCREENS: readonly (readonly [string, string])[] = [
  ['overview', '/'],
  ['fleet', '/fleet'],
  ['queues', '/queues'],
  ['queue-detail', '/queues/emails'],
  ['jobs', '/jobs?queue=emails'],
  ['search', '/search'],
  ['dlq', '/dlq'],
  ['cron', '/cron'],
  ['flows', '/flows'],
  ['workflows', '/workflows'],
  ['metrics', '/metrics'],
  ['workers', '/workers'],
  ['relay', '/relay'],
  ['logs', '/logs'],
  ['alerts', '/alerts'],
  ['audit', '/audit'],
  ['server', '/server'],
  ['add-job', '/add-job'],
  ['bulk-add', '/jobs/bulk-add'],
  ['job-inspector', `/job?id=${SAMPLE_JOB}`],
  ['queue-control', '/queue-control'],
  ['dlq-control', '/dlq-control'],
  ['webhooks', '/webhooks'],
  ['diagnostics', '/diagnostics'],
  ['benchmark', '/benchmark'],
  ['database', '/database'],
  ['mcp', '/mcp'],
  ['usage', '/usage'],
  ['s3', '/s3'],
  ['settings', '/settings'],
  ['classic-overview', '/overview-classic'],
  ['classic-queues', '/queues-classic'],
  ['classic-queue-detail', '/queues-classic/emails'],
  ['classic-jobs', '/jobs-classic'],
  ['classic-dlq', '/dlq-classic'],
  ['classic-cron', '/cron-classic'],
  ['classic-metrics', '/metrics-classic'],
  ['classic-workers', '/workers-classic'],
  ['classic-logs', '/logs-classic'],
  ['classic-usage', '/usage-classic'],
  ['classic-s3', '/s3-classic'],
  ['not-found', '/this-page-does-not-exist'],
];

/** The eight numbered views of the home page gallery, also captured in the Light theme. */
const LIGHT = new Set(['overview', 'queues', 'workers', 'cron', 'dlq', 'logs', 'workflows', 'fleet']);

const HIDE_DEMO_CHROME = `
  [title^="Showing canned sample data"] { display: none !important; }
  div:has(> div > code[title^="bunx bunqueue-dashboard"]) { display: none !important; }
  *, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; caret-color: transparent !important; }
`;

/** Client-side navigation: a reload would be fine too, but this keeps one warm session. */
async function open(page: Page, route: string, settle = 1200): Promise<void> {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(settle);
}

async function capture(theme: 'cyber' | 'light', names: (name: string) => boolean, dir: string) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    permissions: ['notifications'],
  });
  await context.addInitScript((value) => {
    window.localStorage.setItem('bq-dash-theme', JSON.stringify({ state: { theme: value }, version: 2 }));
  }, theme);
  // Demo mode answers every API call in the page. Anything that still reaches the
  // network could carry a real broker's data, so it is blocked and fails the run.
  const escaped: string[] = [];
  let current = 'boot';
  await context.route(
    (url) => url.origin !== ORIGIN || /^\/(api|agent)(\/|$)/.test(url.pathname),
    (route) => {
      escaped.push(`${current}: ${route.request().url()}`);
      return route.abort();
    }
  );
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/?demo`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: HIDE_DEMO_CHROME });
  mkdirSync(dir, { recursive: true });
  for (const [name, route] of SCREENS) {
    if (!names(name)) continue;
    current = name;
    await open(page, route, SETTLE[name]);
    await page.mouse.move(VIEWPORT.width - 4, VIEWPORT.height - 4);
    await page.screenshot({ path: join(dir, `${name}.png`) });
    console.log(`${theme.padEnd(5)} ${name}`);
  }
  await browser.close();
  if (escaped.length > 0) {
    throw new Error(`Requests left demo mode, the screenshots may show real data:\n${escaped.join('\n')}`);
  }
}

const light = (name: string) => LIGHT.has(name) && wanted(name);
await capture('cyber', wanted, OUT);
if (SCREENS.some(([name]) => light(name))) await capture('light', light, join(OUT, 'light'));
const written = SCREENS.filter(([name]) => wanted(name)).length + SCREENS.filter(([name]) => light(name)).length;
console.log(`Wrote ${written} screenshots to docs/screenshots`);
