// Parser of `git show -s --format=%H%x1f%an%x1f%ae%x1f%ct%x1f%P%x1f%B` (FR-026, AC-37): bullets,
// co-authors kept apart from the message, committer date and parents that may not be on the map.
import { describe, expect, it } from 'vitest';
import { parseCommitDetail } from '../../../src/git/parse/detail';

const H = 'a'.repeat(40);
const P1 = 'b'.repeat(40);
const P2 = 'c'.repeat(40);
const SEP = '\u001f';

function output(
  message: string,
  parents: string[] = [P1],
  fields: { name?: string; email?: string; time?: string } = {},
): string {
  return [
    H,
    fields.name ?? 'Ada Lovelace',
    fields.email ?? 'ada@example.com',
    fields.time ?? '1700000000',
    parents.join(' '),
    message,
  ].join(SEP);
}

const everything = (): boolean => true;

describe('parseCommitDetail', () => {
  it('reads the author, the committer date and the message', () => {
    const detail = parseCommitDetail(output('Add login\n\nLong explanation.\n'), everything);
    expect(detail).toMatchObject({
      hash: H,
      authorName: 'Ada Lovelace',
      authorEmail: 'ada@example.com',
      committerTime: 1_700_000_000,
      message: 'Add login\n\nLong explanation.',
      bulletLines: [],
      coAuthors: [],
    });
  });

  it('collects the lines that start with "- " or "* " as bullets (AC-37)', () => {
    const detail = parseCommitDetail(
      output('Title\n\nIntro\n- first\n* second\n  - indented\n-not a bullet\nplain\n'),
      everything,
    );
    expect(detail?.bulletLines).toEqual(['- first', '* second']);
    // The message keeps every line: the strip decides how to draw the bullets.
    expect(detail?.message).toContain('- first\n* second');
  });

  it('keeps the co-authors apart from the message (AC-37)', () => {
    const detail = parseCommitDetail(
      output(
        'Pair work\n\n- one\n\nCo-authored-by: Grace Hopper <grace@example.com>\nco-authored-by: Alan Turing <alan@example.com>\n',
      ),
      everything,
    );
    expect(detail?.coAuthors).toEqual([
      'Grace Hopper <grace@example.com>',
      'Alan Turing <alan@example.com>',
    ]);
    expect(detail?.message).toBe('Pair work\n\n- one');
    expect(detail?.message).not.toMatch(/co-authored-by/i);
  });

  it('does not take a co-author line out of the middle of a sentence', () => {
    const detail = parseCommitDetail(
      output('Title\n\nWe talked about Co-authored-by: lines in review.\n'),
      everything,
    );
    expect(detail?.coAuthors).toEqual([]);
    expect(detail?.message).toContain('We talked about Co-authored-by: lines');
  });

  it('uses the committer date, not the author date', () => {
    expect(
      parseCommitDetail(output('x', [P1], { time: '1234567890' }), everything)?.committerTime,
    ).toBe(1_234_567_890);
  });

  it('gives the short hash of every parent and whether it is on the map', () => {
    const detail = parseCommitDetail(output('Merge', [P1, P2]), (hash) => hash === P1);
    expect(detail?.parents).toEqual([
      { short: P1.slice(0, 7), available: true },
      { short: P2.slice(0, 7), available: false },
    ]);
  });

  it('has no parents for the initial commit', () => {
    expect(parseCommitDetail(output('Initial', []), everything)?.parents).toEqual([]);
  });

  it('normalises line endings and trims the end of the message', () => {
    const detail = parseCommitDetail(output('Title\r\n\r\nBody\r\n\r\n\r\n'), everything);
    expect(detail?.message).toBe('Title\n\nBody');
  });

  it('keeps a message that contains the separator', () => {
    const detail = parseCommitDetail(output(`Title${SEP}with separator`), everything);
    expect(detail?.message).toBe(`Title${SEP}with separator`);
  });

  it('copes with a commit that has no message', () => {
    expect(parseCommitDetail(output(''), everything)?.message).toBe('');
  });

  it('rejects output that is not a detail', () => {
    expect(parseCommitDetail('', everything)).toBeNull();
    expect(parseCommitDetail('nonsense', everything)).toBeNull();
    expect(parseCommitDetail(output('x').replace(H, 'zz'), everything)).toBeNull();
    expect(parseCommitDetail(output('x', [P1], { time: 'soon' }), everything)).toBeNull();
    expect(parseCommitDetail(output('x', ['nothash']), everything)).toBeNull();
  });
});
