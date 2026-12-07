import { expect, expectNoBrowserErrors, test } from '../fixtures';

const SITE = 'https://egeominotti.github.io/bunqueue-dashboard/docs';

interface Graph {
  '@graph': { '@type': string; [key: string]: unknown }[];
}

async function graphTypes(page: import('@playwright/test').Page): Promise<string[]> {
  const raw = await page.locator('script[type="application/ld+json"]').first().textContent();
  return (JSON.parse(raw ?? '{}') as Graph)['@graph'].map((node) => node['@type']);
}

test('every page type carries canonical, social and structured data', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('bunqueue dashboard: the web dashboard for Bunqueue');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}/`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    `${SITE}/og.png`
  );
  expect(await graphTypes(page)).toEqual(
    expect.arrayContaining(['WebSite', 'SoftwareApplication', 'WebPage', 'FAQPage'])
  );
  await expect(page.locator('h1')).toHaveCount(1);

  await page.goto('/guide/queues');
  await expect(page).toHaveTitle('Queues | bunqueue dashboard');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${SITE}/guide/queues`
  );
  await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
    'href',
    '/guide/queues.md'
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /queue/i);
  expect(await graphTypes(page)).toEqual(expect.arrayContaining(['TechArticle', 'BreadcrumbList']));
  for (const image of await page.locator('.vp-doc img').all()) {
    expect((await image.getAttribute('alt'))?.length).toBeGreaterThan(10);
  }
});

test('AI tools get an index, a full copy and a Markdown copy of each page', async ({ request }) => {
  const index = await (await request.get('/llms.txt')).text();
  expect(index).toContain('# bunqueue dashboard');
  expect(index).toContain('bunx bunqueue-dashboard');
  expect(index).toMatch(/\]\(https:\/\/egeominotti\.github\.io\/[^)]*quickstart\.md\)/);
  expect((await request.get('/llms-full.txt')).ok()).toBe(true);
  for (const path of ['/quickstart.md', '/guide/queues.md', '/deploy.md', '/ai.md']) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    expect(await response.text(), path).toMatch(/^(---\n[\s\S]*?\n---\n+)?# /);
  }
  expect(await (await request.get('/robots.txt')).text()).toContain('sitemap.xml');
  expect(await (await request.get('/sitemap.xml')).text()).toContain(`${SITE}/guide/queues`);
});

test('the home gallery switches real screenshots by tab and by number key', async ({
  page,
  browserErrors,
}) => {
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Dashboard views' });
  await expect(tabs.getByRole('tab')).toHaveCount(8);
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await expect(page.getByRole('tabpanel').locator('img:visible')).toHaveAttribute(
    'alt',
    /^Overview screen/
  );

  await tabs.getByRole('tab', { name: /Queues/ }).click();
  await expect(page.getByRole('tabpanel').locator('img:visible')).toHaveAttribute(
    'alt',
    /^Queues screen/
  );
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: /Workers/ })).toHaveAttribute('aria-selected', 'true');

  await page.locator('h1').click();
  await page.keyboard.press('7');
  await expect(tabs.getByRole('tab', { name: /Workflows/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const shot = page.getByRole('tabpanel').locator('img:visible');
  await expect(shot).toHaveJSProperty('complete', true);
  expect(await shot.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1280);
  expectNoBrowserErrors(browserErrors);
});

test('a page offers its Markdown copy and a breadcrumb', async ({ page, browserErrors }) => {
  await page.goto('/guide/dlq');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Queues');
  await page.getByRole('button', { name: 'More ways to use this page' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: /View as Markdown/ })).toHaveAttribute(
    'href',
    '/guide/dlq.md'
  );
  await expect(menu.getByRole('menuitem', { name: /Open in Claude/ })).toHaveAttribute(
    'href',
    /claude\.ai\/new\?q=.*guide%2Fdlq\.md/
  );
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expectNoBrowserErrors(browserErrors);
});
