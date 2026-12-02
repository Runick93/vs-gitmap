// Output channel logging must not leak paths outside the repository (contracts/git-commands.md).
import { describe, expect, it } from 'vitest';
import { createLogger, redactPaths } from '../../../src/shared/log';

describe('redactPaths', () => {
  it('leaves text without paths untouched', () => {
    expect(redactPaths('git exited with code 128', [])).toBe('git exited with code 128');
    expect(redactPaths('and/or 1/2 v1.2/x', [])).toBe('and/or 1/2 v1.2/x');
  });

  it('keeps paths inside the allowed roots', () => {
    expect(redactPaths('read C:\\repos\\app\\src\\a.ts', ['C:\\repos\\app'])).toBe(
      'read C:\\repos\\app\\src\\a.ts',
    );
    expect(redactPaths('read c:/repos/app/src/a.ts', ['C:\\repos\\app'])).toBe(
      'read c:/repos/app/src/a.ts',
    );
    expect(redactPaths('open /home/u/app/x.txt', ['/home/u/app'])).toBe('open /home/u/app/x.txt');
  });

  it('redacts paths outside the allowed roots', () => {
    expect(redactPaths('config at C:\\Users\\me\\.gitconfig', ['C:\\repos\\app'])).toBe(
      'config at <path>',
    );
    expect(redactPaths('fatal: cannot read /etc/gitconfig now', ['/home/u/app'])).toBe(
      'fatal: cannot read <path> now',
    );
    expect(redactPaths('spawn /usr/bin/git ENOENT', [])).toBe('spawn <path> ENOENT');
  });

  it('does not treat a sibling folder with the same prefix as inside the root', () => {
    expect(redactPaths('/home/u/app-secrets/key', ['/home/u/app'])).toBe('<path>');
    expect(redactPaths('C:\\repos\\app2\\x', ['C:\\repos\\app'])).toBe('<path>');
  });

  it('does not touch URLs', () => {
    expect(redactPaths('see https://example.com/a/b', [])).toBe('see https://example.com/a/b');
  });
});

describe('createLogger', () => {
  it('prefixes the level and redacts with the current roots', () => {
    const lines: string[] = [];
    let roots = ['/repo'];
    const logger = createLogger(
      (line) => lines.push(line),
      () => roots,
    );
    logger.info('opened /repo/.git and /home/u/.gitconfig');
    roots = ['/other'];
    logger.warn('lost /repo/x');
    logger.error('boom');
    logger.debug('details');
    expect(lines).toEqual([
      '[info] opened /repo/.git and <path>',
      '[warn] lost <path>',
      '[error] boom',
      '[debug] details',
    ]);
  });
});
