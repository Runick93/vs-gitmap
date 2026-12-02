// Parity of the texts of the interface (AC-68): every text the webview asks for with `t('...')`
// is sent by the extension (`strings.ts`) and has its Spanish translation, so no text is left in
// one language only. The texts of the extension and of the manifest are checked in l10n.test.ts.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..', '..');
const read = (...parts: string[]): string => readFileSync(join(root, ...parts), 'utf8');

const bundle = JSON.parse(read('l10n', 'bundle.l10n.es.json')) as Record<string, string>;

/** The English keys that the extension sends to the webview. */
function sentKeys(): Set<string> {
  const keys = new Set<string>();
  for (const match of read('src', 'l10n', 'strings.ts').matchAll(
    /\[\s*'((?:[^'\\]|\\.)*)'\s*,\s*vscode\.l10n\.t\(/g,
  )) {
    keys.add((match[1] ?? '').replace(/\\'/g, "'"));
  }
  return keys;
}

/** The literal texts the webview translates with `t('...')`. */
function requestedKeys(): Map<string, string> {
  const found = new Map<string, string>();
  const dir = join(root, 'src', 'webview');
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.ts'))) {
    const text = readFileSync(join(dir, name), 'utf8');
    for (const match of text.matchAll(/(?<![\w.])t\(\s*'((?:[^'\\]|\\.)*)'\s*\)/g)) {
      found.set((match[1] ?? '').replace(/\\'/g, "'"), name);
    }
  }
  return found;
}

describe('texts of the webview', () => {
  it('finds the texts it asks for', () => {
    expect(requestedKeys().size).toBeGreaterThan(10);
    expect(sentKeys().size).toBeGreaterThan(10);
  });

  it('sends every text the webview asks for', () => {
    const sent = sentKeys();
    for (const [key, file] of requestedKeys()) {
      expect(sent.has(key), `${file} asks for "${key}", which strings.ts does not send`).toBe(true);
    }
  });

  it('translates every text it sends into Spanish', () => {
    for (const key of sentKeys()) {
      expect(bundle[key], `no Spanish text for "${key}"`).toBeTruthy();
    }
  });
});
