// Parser of `git for-each-ref refs/heads refs/tags --format=%(refname)%00%(objectname)%00%(*objectname)`
// and of HEAD (contracts/git-commands.md). Remote branches are never read (FR-013).
import { describe, expect, it } from 'vitest';
import { parseHead, parseRefs } from '../../../src/git/parse/refs';
import type { HeadInfo } from '../../../src/shared/types';

const h = (n: number): string => n.toString(16).padStart(40, '0');
const line = (ref: string, object: string, peeled = ''): string =>
  `${ref}\u0000${object}\u0000${peeled}`;
const output = (...lines: string[]): string => lines.map((l) => `${l}\n`).join('');

const ON_MAIN: HeadInfo = { detached: false, branch: 'main', target: h(3) };

describe('parseRefs', () => {
  it('reads local branches and marks the one HEAD is on', () => {
    const refs = parseRefs(
      output(line('refs/heads/dev', h(2)), line('refs/heads/main', h(3))),
      ON_MAIN,
    );
    expect(refs).toEqual([
      { name: 'dev', kind: 'branch', target: h(2), isHead: false },
      { name: 'main', kind: 'branch', target: h(3), isHead: true },
    ]);
  });

  it('keeps the slashes of branch names', () => {
    const refs = parseRefs(output(line('refs/heads/feature/login/v2', h(1))), null);
    expect(refs[0]?.name).toBe('feature/login/v2');
  });

  it('resolves an annotated tag to the commit it points to', () => {
    const refs = parseRefs(output(line('refs/tags/v1.0', h(9), h(1))), null);
    expect(refs).toEqual([{ name: 'v1.0', kind: 'tag', target: h(1), isHead: false }]);
  });

  it('uses the object itself for a lightweight tag', () => {
    const refs = parseRefs(output(line('refs/tags/v0.1', h(1))), null);
    expect(refs).toEqual([{ name: 'v0.1', kind: 'tag', target: h(1), isHead: false }]);
  });

  it('leaves out remote branches and any other namespace (AC-17)', () => {
    const refs = parseRefs(
      output(
        line('refs/heads/main', h(3)),
        line('refs/remotes/origin/main', h(3)),
        line('refs/remotes/origin/feature', h(4)),
        line('refs/notes/commits', h(5)),
        line('refs/stash', h(6)),
        line('refs/gitmap-fixture/x', h(7)),
        line('refs/pull/1/head', h(8)),
      ),
      ON_MAIN,
    );
    expect(refs.map((r) => r.name)).toEqual(['main']);
  });

  it('adds a HEAD entry when HEAD is detached, and marks no branch as HEAD', () => {
    const head: HeadInfo = { detached: true, target: h(2) };
    const refs = parseRefs(output(line('refs/heads/main', h(3))), head);
    expect(refs).toEqual([
      { name: 'main', kind: 'branch', target: h(3), isHead: false },
      { name: 'HEAD', kind: 'head', target: h(2), isHead: true },
    ]);
  });

  it('does not mark a branch when HEAD is on a branch that does not exist yet', () => {
    const head: HeadInfo = { detached: false, branch: 'ghost', target: h(3) };
    const refs = parseRefs(output(line('refs/heads/main', h(3))), head);
    expect(refs.every((r) => !r.isHead)).toBe(true);
  });

  it.each([
    ['empty output', ''],
    ['blank lines', '\n\n'],
    ['no separators', 'refs/heads/main\n'],
    ['a bad object', `${line('refs/heads/main', 'nothash')}\n`],
    ['a bad peeled object', `${line('refs/tags/v1', h(1), 'zz')}\n`],
    ['an empty name', `${line('refs/heads/', h(1))}\n`],
  ])('ignores %s', (_label, text) => {
    expect(parseRefs(text, null)).toEqual([]);
  });

  it('accepts a CRLF output', () => {
    const refs = parseRefs(`${line('refs/heads/main', h(3))}\r\n`, null);
    expect(refs).toHaveLength(1);
  });
});

describe('parseHead', () => {
  it('is on a branch when symbolic-ref answers', () => {
    expect(parseHead(`${h(3)}\n`, 'refs/heads/main\n')).toEqual({
      detached: false,
      branch: 'main',
      target: h(3),
    });
  });

  it('keeps the slashes of the branch name', () => {
    expect(parseHead(h(3), 'refs/heads/feature/x')?.branch).toBe('feature/x');
  });

  it('is detached when symbolic-ref fails (null)', () => {
    expect(parseHead(`${h(2)}\n`, null)).toEqual({ detached: true, target: h(2) });
  });

  it('is detached when symbolic-ref answers with something that is not a local branch', () => {
    expect(parseHead(h(2), 'refs/remotes/origin/main')).toEqual({ detached: true, target: h(2) });
  });

  it('is null when HEAD does not resolve to a commit', () => {
    expect(parseHead('', 'refs/heads/main')).toBeNull();
    expect(parseHead('HEAD\n', null)).toBeNull();
  });
});
