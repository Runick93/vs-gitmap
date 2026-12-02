// The style sheet makes only the message of the strip scrollable (AC-63): the cards of the
// header and of the table do not move with it. The DOM side is in
// tests/unit/webview/strip-scroll.test.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '..', '..', 'src', 'webview', 'styles.css'), 'utf8');

/** The declarations of the rule whose selector is exactly `selector` (a class). */
function rule(selector: string): string {
  const start = css.search(new RegExp(`^${selector.replace('.', '\\.')}\\s*\\{`, 'm'));
  if (start < 0) return '';
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

describe('style sheet of the strip', () => {
  it('scrolls the message on its own', () => {
    expect(rule('.strip-message')).toMatch(/overflow-y:\s*auto/);
  });

  it('does not scroll the strip itself, or the cards would move with the message', () => {
    const strip = rule('.strip');
    expect(strip).not.toBe('');
    expect(strip).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
  });
});
