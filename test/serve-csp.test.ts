import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { documentCsp, RESPONSE_SECURITY_HEADERS } from '../scripts/servePolicy';
import { handler } from './scripts-fixes.helpers';

const sha = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

describe('document Content-Security-Policy', () => {
  it('pins every inline script by hash and leaves external scripts to self', () => {
    const inline = "document.documentElement.dataset.theme='cyber';";
    const html = `<html><head><script>${inline}</script><script type="module" src="/assets/app.js"></script></head></html>`;
    const csp = documentCsp(html);
    expect(csp).toStartWith(RESPONSE_SECURITY_HEADERS['Content-Security-Policy']);
    expect(csp).toEndWith(`script-src 'self' ${sha(inline)}`);
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('covers the pre-paint script shipped in index.html', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const open = html.indexOf('<script>');
    expect(open).toBeGreaterThan(-1);
    const start = open + '<script>'.length;
    const inline = html.slice(start, html.indexOf('</script>', start));
    expect(inline.length).toBeGreaterThan(0);
    expect(documentCsp(html)).toContain(sha(inline));
  });

  it('is served on the document and on assets alike', async () => {
    const serve = handler({ indexHtml: '<html><script>1</script></html>' });
    for (const path of ['/', '/queues']) {
      const res = await serve(new Request(`http://localhost:8080${path}`));
      expect(res.headers.get('Content-Security-Policy')).toContain(sha('1'));
      expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
      expect(res.headers.get('Permissions-Policy')).toContain('camera=()');
    }
  });

  it('allows no form posts, frames or plugins from elsewhere', () => {
    const base = RESPONSE_SECURITY_HEADERS['Content-Security-Policy'];
    expect(base).toContain("frame-ancestors 'none'");
    expect(base).toContain("object-src 'none'");
    expect(base).toContain("form-action 'self'");
    expect(base).toContain("base-uri 'self'");
  });
});
