// Output channel logging must not leak paths outside the repository (contracts/git-commands.md).
import { describe, expect, it } from 'vitest';
import { GitError } from '../../../src/git/runner';
import { noDataFromError } from '../../../src/map/nodata';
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

describe('author data in the output channel', () => {
  const lines = (message: string): string => {
    const written: string[] = [];
    createLogger(
      (line) => written.push(line),
      () => ['/repo'],
    ).warn(message);
    return written.join('\n');
  };

  it('does not write email addresses', () => {
    const line = lines('failed for ada@example.com while reading');
    expect(line).not.toContain('ada@example.com');
    expect(line).toContain('<email>');
  });

  it('does not write author, committer or co-author lines', () => {
    const line = lines(
      'Author: Ada Lovelace <ada@example.com>\nCo-authored-by: Grace Hopper <grace@example.com> x',
    );
    for (const secret of ['Ada', 'Lovelace', 'Grace', 'Hopper', 'example.com']) {
      expect(line, secret).not.toContain(secret);
    }
  });

  it('keeps ordinary text, such as a short hash or a branch name', () => {
    expect(lines('read 1a2b3c4 on feature/login')).toBe('[warn] read 1a2b3c4 on feature/login');
  });
});

describe('the errors the user sees', () => {
  const error = new GitError('exit', 'git: exited with code 128', {
    exitCode: 128,
    stderr:
      'fatal: bad object in /home/someone/secret/repo/.git for Ada Lovelace <ada@example.com>',
  });

  it('do not carry the output of git, with its paths and names', () => {
    expect(error.message).not.toContain('/home/someone');
    expect(error.message).not.toContain('ada@example.com');
    const noData = JSON.stringify(noDataFromError(error));
    expect(noData).not.toContain('/home/someone');
    expect(noData).not.toContain('ada@example.com');
    expect(noData).not.toContain('Ada');
  });

  it('are classified without giving the output of git back', () => {
    expect(noDataFromError(error)).toEqual({ reason: 'corrupt' });
    expect(noDataFromError(new Error('C:\\Users\\me\\x failed'))).toEqual({ reason: 'corrupt' });
  });
});
