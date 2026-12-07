#!/usr/bin/env bun
/// <reference lib="dom" />
/**
 * Render the docs social card (docs/public/og.png, 1200x630) and the touch icon
 * (docs/public/apple-touch-icon.png, 180x180) from the real Overview screenshot.
 * Runs as part of `bun run docs:screenshots`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dir, '..');
const dataUri = (path: string, type: string) =>
  `data:${type};base64,${readFileSync(join(root, path)).toString('base64')}`;

const sans = dataUri(
  'node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2',
  'font/woff2'
);
const mono = dataUri(
  'node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  'font/woff2'
);
const shot = dataUri('docs/screenshots/overview.png', 'image/png');
const icon = dataUri('docs/public/favicon.svg', 'image/svg+xml');

const card = `<!doctype html><html><head><style>
  @font-face { font-family: Sans; src: url(${sans}) format('woff2'); font-weight: 100 700; }
  @font-face { font-family: Mono; src: url(${mono}) format('woff2'); font-weight: 100 800; }
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #070a0f; color: #e6edf7; font-family: Sans; }
  .text { position: absolute; top: 64px; left: 64px; width: 470px; }
  .mark { font-family: Mono; font-weight: 700; font-size: 26px; color: #ff3b93; white-space: pre; }
  h1 { margin-top: 44px; font-size: 68px; line-height: 1.02; font-weight: 600; letter-spacing: -0.04em; }
  p { margin-top: 26px; font-size: 26px; line-height: 1.4; color: #b4c0d2; }
  .cmd { position: absolute; left: 64px; bottom: 64px; padding: 14px 20px; border: 1px solid #2f3e57; border-radius: 10px; background: #0b1018; font-family: Mono; font-size: 24px; }
  .cmd b { color: #ff3b93; }
  img { position: absolute; top: 64px; left: 580px; width: 1000px; border: 1px solid #2f3e57; border-radius: 14px; box-shadow: 0 40px 80px -30px #000; }
</style></head><body>
  <div class="text">
    <div class="mark">(\\(\\ bunqueue dashboard</div>
    <h1>The web dashboard for Bunqueue</h1>
    <p>Watch queues and jobs live, fix failed jobs, run the server.</p>
  </div>
  <div class="cmd"><b>$</b> bunx bunqueue-dashboard</div>
  <img src="${shot}" alt="" />
</body></html>`;

const touch = `<!doctype html><html><body style="margin:0;background:#070a0f">
  <img src="${icon}" width="180" height="180" style="display:block" alt="" />
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(card, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(root, 'docs/public/og.png') });
await page.setViewportSize({ width: 180, height: 180 });
await page.setContent(touch, { waitUntil: 'load' });
await page.screenshot({ path: join(root, 'docs/public/apple-touch-icon.png') });
await browser.close();
console.log('Wrote docs/public/og.png and docs/public/apple-touch-icon.png');
