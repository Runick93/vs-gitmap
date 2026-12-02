// Constitution principle II + research R13: strict CSP, nonce, only packaged resources.
// Written before src/map/html.ts exists (principle IX).
import { describe, expect, it } from 'vitest';
import { buildWebviewHtml, createNonce, type WebviewHtmlOptions } from '../../../src/map/html';

const CSP_SOURCE = 'https://*.vscode-cdn.net';
const SCRIPT_URI = 'https://file%2B.vscode-resource.vscode-cdn.net/ext/dist/webview/main.js';
const STYLE_URI = 'https://file%2B.vscode-resource.vscode-cdn.net/ext/dist/webview/styles.css';

function options(overrides: Partial<WebviewHtmlOptions> = {}): WebviewHtmlOptions {
  return {
    cspSource: CSP_SOURCE,
    nonce: 'abcdef0123456789abcdef0123456789',
    scriptUri: SCRIPT_URI,
    styleUri: STYLE_URI,
    title: 'GitMap',
    lang: 'es',
    ...overrides,
  };
}

function policyOf(html: string): Map<string, string[]> {
  const match = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i.exec(html);
  expect(match, 'the page declares a CSP meta tag').not.toBeNull();
  const directives = new Map<string, string[]>();
  for (const part of (match?.[1] ?? '').split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) directives.set(name, values);
  }
  return directives;
}

describe('createNonce', () => {
  it('produces at least 128 bits of alphanumeric randomness', () => {
    expect(createNonce()).toMatch(/^[A-Za-z0-9]{32,}$/);
  });

  it('is different on every call', () => {
    const nonces = new Set(Array.from({ length: 200 }, () => createNonce()));
    expect(nonces.size).toBe(200);
  });
});

describe('webview CSP', () => {
  it('starts from default-src none and blocks connections', () => {
    const policy = policyOf(buildWebviewHtml(options()));
    expect(policy.get('default-src')).toEqual(["'none'"]);
    expect(policy.get('connect-src')).toEqual(["'none'"]);
  });

  it('allows scripts only with the nonce', () => {
    const html = buildWebviewHtml(options());
    expect(policyOf(html).get('script-src')).toEqual([`'nonce-abcdef0123456789abcdef0123456789'`]);
  });

  it('never allows unsafe-inline, unsafe-eval or wildcards', () => {
    const policy = [...policyOf(buildWebviewHtml(options())).values()].flat();
    for (const value of policy) {
      expect(value).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|^\*$|^https?:$|^wss?:$/);
    }
  });

  it('allows styles and fonts only from the webview source, images also from data:', () => {
    const policy = policyOf(buildWebviewHtml(options()));
    expect(policy.get('style-src')).toEqual([CSP_SOURCE]);
    expect(policy.get('font-src')).toEqual([CSP_SOURCE]);
    expect(policy.get('img-src')).toEqual([CSP_SOURCE, 'data:']);
  });

  it('accepts the real cspSource of VS Code, a list of sources', () => {
    const html = buildWebviewHtml(options({ cspSource: "'self' https://*.vscode-cdn.net" }));
    const policy = policyOf(html);
    expect(policy.get('style-src')).toEqual(["'self'", 'https://*.vscode-cdn.net']);
    expect(policy.get('img-src')).toEqual(["'self'", 'https://*.vscode-cdn.net', 'data:']);
    expect(policy.get('script-src')).toHaveLength(1);
  });

  it('rejects a cspSource that could add directives', () => {
    for (const cspSource of ['', '   ', "'self'; script-src *", '"x', '<x>', 'a\nb']) {
      expect(() => buildWebviewHtml(options({ cspSource }))).toThrow();
    }
  });

  it('forbids base uris and form submissions', () => {
    const policy = policyOf(buildWebviewHtml(options()));
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
  });

  it('references no remote resource other than the packaged ones', () => {
    const html = buildWebviewHtml(options());
    const stripped = html
      .split(CSP_SOURCE)
      .join('')
      .split(SCRIPT_URI)
      .join('')
      .split(STYLE_URI)
      .join('');
    expect(stripped).not.toMatch(/https?:\/\//i);
    expect(stripped).not.toMatch(/\/\/[a-z0-9.-]+\.[a-z]{2,}/i);
  });

  it('puts the nonce on every script and loads the packaged bundle and stylesheet', () => {
    const html = buildWebviewHtml(options());
    const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('nonce="abcdef0123456789abcdef0123456789"');
    expect(scripts[0]).toContain(`src="${SCRIPT_URI}"`);
    expect(html).toContain(`<link rel="stylesheet" href="${STYLE_URI}"`);
  });

  it('has no inline script bodies, style attributes, style blocks or event handlers', () => {
    const html = buildWebviewHtml(options());
    expect(html).not.toMatch(/<script\b[^>]*>\s*(?!<\/script>)\S/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/javascript:/i);
  });

  it('is a complete document with the language and a mount point', () => {
    const html = buildWebviewHtml(options());
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('id="app"');
    expect(html).toContain('<meta charset="UTF-8">');
  });

  it('escapes hostile values in title, language and attributes', () => {
    const html = buildWebviewHtml(
      options({ title: '"><script>alert(1)</script>', lang: '"><img src=x onerror=alert(1)>' }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html.match(/<script\b/gi)).toHaveLength(1);
  });

  it('rejects a nonce that could break out of the attribute or the policy', () => {
    for (const nonce of ['', 'a"b', "a'b", 'a b', 'a;b', 'a<b>']) {
      expect(() => buildWebviewHtml(options({ nonce }))).toThrow();
    }
  });
});
