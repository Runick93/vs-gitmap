// Every runtime text must be translated (FR-040): each `vscode.l10n.t('...')` literal in src/
// has its Spanish entry, the reasons of "No Data" match the shared texts, and the manifest
// has the same keys in both languages.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REASON_TEXT_KEYS } from '../../src/shared/nodata-text';

const root = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

function literals(): string[] {
  const found = new Set<string>();
  const pattern = /l10n\.t\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  for (const file of sources(join(root, 'src'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
      const raw = match[1] ?? match[2] ?? '';
      found.add(JSON.parse(`"${raw.replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"')}"`) as string);
    }
  }
  return [...found];
}

const bundle = JSON.parse(
  readFileSync(join(root, 'l10n', 'bundle.l10n.es.json'), 'utf8'),
) as Record<string, string>;

describe('runtime texts', () => {
  it('finds the l10n calls of the source', () => {
    expect(literals().length).toBeGreaterThan(5);
  });

  it('has a Spanish translation for every text', () => {
    for (const text of literals()) {
      expect(bundle[text], `missing in l10n/bundle.l10n.es.json: ${text}`).toBeTruthy();
    }
  });

  it('keeps no stale entries in the Spanish bundle', () => {
    const used = new Set(literals());
    for (const key of Object.keys(bundle)) {
      expect(used.has(key), `unused entry: ${key}`).toBe(true);
    }
  });

  it('translates the "No Data" reasons the webview shows', () => {
    const used = new Set(literals());
    for (const key of Object.values(REASON_TEXT_KEYS)) {
      expect(used.has(key), `strings.ts lacks: ${key}`).toBe(true);
    }
  });

  it('keeps the placeholders of every translation', () => {
    for (const [key, value] of Object.entries(bundle)) {
      const placeholders = (text: string): string[] => (text.match(/\{\d+\}/g) ?? []).sort();
      expect(placeholders(value), key).toEqual(placeholders(key));
    }
  });
});

describe('manifest texts', () => {
  it('has the same keys in English and Spanish', () => {
    const en = JSON.parse(readFileSync(join(root, 'package.nls.json'), 'utf8')) as object;
    const es = JSON.parse(readFileSync(join(root, 'package.nls.es.json'), 'utf8')) as object;
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });
});
