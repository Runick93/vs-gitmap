// The parsers of `git diff-tree` (FR-027 to FR-030): states of the files and which are binary.
import { describe, expect, it } from 'vitest';
import { parseChanges } from '../../../src/git/parse/changes';

const ZERO = '0'.repeat(40);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);

/** A `--raw -z` entry: the metadata and then each path, all separated by NUL. */
const raw = (...entries: string[]): string => entries.map((entry) => `${entry}\0`).join('');

describe('parseChanges: states', () => {
  it('reads an added, a modified and a deleted file', () => {
    const output = raw(
      `:000000 100644 ${ZERO} ${A} A`,
      'src/new.ts',
      `:100644 100644 ${A} ${B} M`,
      'src/changed.ts',
      `:100644 000000 ${B} ${ZERO} D`,
      'src/gone.ts',
    );
    expect(parseChanges(output, '')).toEqual([
      { path: 'src/new.ts', oldPath: null, status: 'A', oldOid: null, newOid: A, binary: false },
      { path: 'src/changed.ts', oldPath: null, status: 'M', oldOid: A, newOid: B, binary: false },
      { path: 'src/gone.ts', oldPath: null, status: 'D', oldOid: B, newOid: null, binary: false },
    ]);
  });

  it('reads a rename with both paths and the similarity after the letter', () => {
    const output = raw(`:100644 100644 ${A} ${B} R087`, 'old/name.ts', 'new/name.ts');
    expect(parseChanges(output, '')).toEqual([
      {
        path: 'new/name.ts',
        oldPath: 'old/name.ts',
        status: 'R',
        oldOid: A,
        newOid: B,
        binary: false,
      },
    ]);
  });

  it('keeps the order of git and reads entries after a rename', () => {
    const output = raw(
      `:100644 100644 ${A} ${A} R100`,
      'a.ts',
      'b.ts',
      `:100644 100644 ${A} ${B} M`,
      'c.ts',
    );
    expect(parseChanges(output, '').map((file) => `${file.status}:${file.path}`)).toEqual([
      'R:b.ts',
      'M:c.ts',
    ]);
  });

  it('handles paths with spaces, non-ASCII characters and quotes as they are', () => {
    const output = raw(`:000000 100644 ${ZERO} ${A} A`, 'dir con espacios/ñandú "x".txt');
    expect(parseChanges(output, '')[0]?.path).toBe('dir con espacios/ñandú "x".txt');
  });

  it('shows a change of type (file to link) as a modification', () => {
    const output = raw(`:100644 120000 ${A} ${B} T`, 'link');
    expect(parseChanges(output, '')[0]).toMatchObject({ path: 'link', status: 'M' });
  });

  it('skips the id of the commit that git writes first for a single commit', () => {
    const output = `${A}\0${raw(`:000000 100644 ${ZERO} ${B} A`, 'first.txt')}`;
    expect(parseChanges(output, '').map((file) => file.path)).toEqual(['first.txt']);
  });

  it('returns nothing for an empty answer', () => {
    expect(parseChanges('', '')).toEqual([]);
  });
});

describe('parseChanges: what is not listed (FR-030, R16)', () => {
  it('skips submodules, on any side', () => {
    const output = raw(
      `:160000 160000 ${A} ${B} M`,
      'vendor/lib',
      `:000000 160000 ${ZERO} ${B} A`,
      'vendor/added',
      `:160000 000000 ${A} ${ZERO} D`,
      'vendor/removed',
      `:100644 100644 ${A} ${B} M`,
      'kept.ts',
    );
    expect(parseChanges(output, '').map((file) => file.path)).toEqual(['kept.ts']);
  });

  it('skips a change that only changes the permissions', () => {
    const output = raw(
      `:100644 100755 ${A} ${A} M`,
      'run.sh',
      `:100644 100644 ${A} ${B} M`,
      'x.ts',
    );
    expect(parseChanges(output, '').map((file) => file.path)).toEqual(['x.ts']);
  });

  it('lists a change of content together with a change of permissions', () => {
    const output = raw(`:100644 100755 ${A} ${B} M`, 'run.sh');
    expect(parseChanges(output, '').map((file) => file.path)).toEqual(['run.sh']);
  });

  it('lists a symbolic link as text', () => {
    const output = raw(`:000000 120000 ${ZERO} ${C} A`, 'latest');
    expect(parseChanges(output, '')).toEqual([
      { path: 'latest', oldPath: null, status: 'A', oldOid: null, newOid: C, binary: false },
    ]);
  });
});

describe('parseChanges: binaries by numstat (FR-030)', () => {
  const output = raw(
    `:100644 100644 ${A} ${B} M`,
    'docs/readme.md',
    `:000000 100644 ${ZERO} ${C} A`,
    'img/logo.png',
  );

  it('marks as binary a file with `-` in both columns', () => {
    const numstat = '3\t1\tdocs/readme.md\0-\t-\timg/logo.png\0';
    expect(parseChanges(output, numstat).map((file) => [file.path, file.binary])).toEqual([
      ['docs/readme.md', false],
      ['img/logo.png', true],
    ]);
  });

  it('finds a renamed binary by its new path', () => {
    const renamed = raw(`:100644 100644 ${A} ${B} R090`, 'a.png', 'b.png');
    const numstat = '-\t-\t\0a.png\0b.png\0';
    expect(parseChanges(renamed, numstat)[0]).toMatchObject({ path: 'b.png', binary: true });
  });

  it('keeps reading numstat entries after a rename', () => {
    const both = raw(
      `:100644 100644 ${A} ${B} R090`,
      'a.txt',
      'b.txt',
      `:000000 100644 ${ZERO} ${C} A`,
      'c.bin',
    );
    const numstat = '1\t1\t\0a.txt\0b.txt\0-\t-\tc.bin\0';
    expect(parseChanges(both, numstat).map((file) => [file.path, file.binary])).toEqual([
      ['b.txt', false],
      ['c.bin', true],
    ]);
  });

  it('treats a file without a numstat line as text', () => {
    expect(parseChanges(output, '').every((file) => !file.binary)).toBe(true);
  });
});

describe('parseChanges: the initial commit', () => {
  it('lists every file as added, as the output of --root has no parent', () => {
    const initial = raw(
      `:000000 100644 ${ZERO} ${A} A`,
      'a.txt',
      `:000000 100644 ${ZERO} ${B} A`,
      'b.txt',
    );
    const numstat = '1\t0\ta.txt\0' + '2\t0\tb.txt\0';
    expect(parseChanges(initial, numstat).map((file) => file.status)).toEqual(['A', 'A']);
  });
});
