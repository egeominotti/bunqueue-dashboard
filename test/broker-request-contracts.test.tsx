import { afterEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { api } from '../src/lib/api';
import { bq } from '../src/lib/bq';
import { explainOriginRefusal } from '../src/lib/originRefusal';
import { buildStreamableHttpCommand, DEFAULT_HTTP_OPTIONS } from '../src/pages/control/mcp/setup';
import { EnvVarsEditor } from '../src/pages/control/server/EnvVarsEditor';
import { buildWebhookBody } from '../src/pages/control/webhooks/model';
import { WebhookForm } from '../src/pages/control/webhooks/WebhookForm';
import { connectionTestFailure } from '../src/pages/settings/health';

const REFUSED = 'Forbidden: origin not allowed';
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('a change that Bunqueue refuses because of the page origin', () => {
  test('names the origin and the setting that allows it', () => {
    expect(explainOriginRefusal(REFUSED, 'https://dash.example.com')).toBe(
      'Bunqueue refuses changes from https://dash.example.com. Add this origin to CORS_ALLOW_ORIGIN on the Bunqueue server.'
    );
  });

  test('leaves every other server message alone', () => {
    expect(explainOriginRefusal('Unauthorized', 'https://dash.example.com')).toBe('Unauthorized');
  });

  test.each([
    ['control pages', () => bq.pause('orders')],
    ['classic pages', () => api.pause('orders')],
  ])('is explained on %s', async (_label, change) => {
    globalThis.fetch = (async () =>
      Response.json({ ok: false, error: REFUSED }, { status: 403 })) as unknown as typeof fetch;
    await expect(change()).rejects.toThrow('CORS_ALLOW_ORIGIN');
  });
});

describe('connection test from another origin', () => {
  const failure = new TypeError('Failed to fetch');

  test('mentions CORS only when the browser would need it', () => {
    expect(
      connectionTestFailure(
        'server',
        'https://queue.example.com',
        failure,
        'https://dash.example.com'
      )
    ).toEndWith('Bunqueue must also list https://dash.example.com in CORS_ALLOW_ORIGIN.');
    for (const base of ['https://dash.example.com/api', '/api']) {
      expect(
        connectionTestFailure('server', base, failure, 'https://dash.example.com')
      ).not.toContain('CORS_ALLOW_ORIGIN');
    }
    expect(
      connectionTestFailure('server', 'https://queue.example.com', failure, 'null')
    ).not.toContain('CORS_ALLOW_ORIGIN');
  });
});

describe('server limits mirrored in the forms', () => {
  test('a webhook secret stops at the length Bunqueue accepts', () => {
    const build = (secret: string) =>
      buildWebhookBody('https://example.com/hook', ['job.failed'], '', secret);
    expect(build('s'.repeat(1_024)).ok).toBe(true);
    expect(build('s'.repeat(1_025))).toEqual({
      ok: false,
      msg: 'Secret must be at most 1024 characters',
    });
  });

  test('the secret field never cuts a longer value silently', () => {
    const html = renderToStaticMarkup(
      createElement(WebhookForm, {
        onAdd: async () => ({ ok: true }),
        beginAdd: () => null,
        onAccepted: () => undefined,
        scopeKey: 'default',
      })
    );
    const field = html.match(/<input[^>]*name="webhook-secret"[^>]*>/)?.[0] ?? '';
    expect(Number(field.match(/maxLength="(\d+)"/i)?.[1])).toBeGreaterThan(1_024);
  });

  test('the connection limits are offered as environment presets', () => {
    const html = renderToStaticMarkup(
      createElement(EnvVarsEditor, { value: {}, onChange: () => undefined })
    );
    for (const name of ['TRUST_PROXY_HOPS', 'TCP_MAX_CONNECTIONS', 'TCP_AUTH_TIMEOUT_MS']) {
      expect(html).toContain(`+ ${name}`);
    }
  });

  test('MCP handlers reach private URLs only after an explicit opt-out', () => {
    expect(buildStreamableHttpCommand(DEFAULT_HTTP_OPTIONS)).not.toContain('ALLOW_PRIVATE_URLS');
    expect(
      buildStreamableHttpCommand({ ...DEFAULT_HTTP_OPTIONS, allowPrivateUrls: true })
    ).toContain('BUNQUEUE_MCP_ALLOW_PRIVATE_URLS=true \\');
  });
});
