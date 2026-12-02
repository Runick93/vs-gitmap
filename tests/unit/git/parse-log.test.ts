// Parser of `git log --topo-order -z --format=%H%x1f%P%x1f%ct%x1f%T%x1f%s` (contracts/git-commands.md).
import { describe, expect, it } from 'vitest';
import { LogParser, parseLog, parseLogRecord } from '../../../src/git/parse/log';

const h = (n: number, length = 40): string => n.toString(16).padStart(length, '0');
const US = '\u001f';
const TREE = 'a'.repeat(40);

function record(hash: string, parents: string[], time: number, subject: string): string {
  return [hash, parents.join(' '), String(time), TREE, subject].join(US);
}

describe('parseLogRecord', () => {
  it('parses a root commit', () => {
    expect(parseLogRecord(record(h(1), [], 1700000000, 'initial commit'))).toEqual({
      hash: h(1),
      short: h(1).slice(0, 7),
      parents: [],
      committerTime: 1700000000,
      subject: 'initial commit',
      tree: TREE,
      kind: 'commit',
    });
  });

  it('parses a commit with one parent', () => {
    const parsed = parseLogRecord(record(h(2), [h(1)], 5, 'second'));
    expect(parsed?.parents).toEqual([h(1)]);
    expect(parsed?.kind).toBe('commit');
  });

  it('marks a commit with two or more parents as a merge', () => {
    const merge = parseLogRecord(record(h(3), [h(1), h(2)], 5, "Merge branch 'x'"));
    expect(merge?.parents).toEqual([h(1), h(2)]);
    expect(merge?.kind).toBe('merge');
    const octopus = parseLogRecord(record(h(4), [h(1), h(2), h(3)], 5, 'Merge octopus'));
    expect(octopus?.kind).toBe('merge');
  });

  it('marks a commit whose title starts with Revert " as a revert', () => {
    expect(parseLogRecord(record(h(2), [h(1)], 5, 'Revert "add feature"'))?.kind).toBe('revert');
    expect(parseLogRecord(record(h(2), [h(1)], 5, 'revert "add feature"'))?.kind).toBe('commit');
    expect(parseLogRecord(record(h(2), [h(1)], 5, 'Reverted the thing'))?.kind).toBe('commit');
  });

  it('keeps a merge a merge even if its title says Revert "', () => {
    expect(parseLogRecord(record(h(3), [h(1), h(2)], 5, 'Revert "x"'))?.kind).toBe('merge');
  });

  it('keeps special characters of the title untouched', () => {
    for (const subject of [
      'fix: a "quoted" \'title\' with | pipes and \\ backslashes',
      'ünïcödé — 日本語 🎉',
      '\ttabbed and  spaced  ',
      '<script>alert(1)</script> & %H %x00',
      '',
    ]) {
      expect(parseLogRecord(record(h(1), [], 1, subject))?.subject).toBe(subject);
    }
  });

  it('accepts SHA-256 hashes', () => {
    const parsed = parseLogRecord(record(h(2, 64), [h(1, 64)], 1, 'x'));
    expect(parsed?.hash).toHaveLength(64);
    expect(parsed?.short).toHaveLength(7);
  });

  it.each([
    ['empty', ''],
    ['missing fields', `${h(1)}${US}${US}5`],
    ['too many fields', `${record(h(1), [], 5, 'x')}${US}extra`],
    ['bad hash', record('zzz', [], 5, 'x')],
    ['uppercase hash', record('A'.repeat(40), [], 5, 'x')],
    ['bad tree', [h(1), '', '5', 'nope', 'x'].join(US)],
    ['bad parent', record(h(1), ['nope'], 5, 'x')],
    ['non numeric time', [h(1), '', 'yesterday', TREE, 'x'].join(US)],
    ['negative time', [h(1), '', '-5', TREE, 'x'].join(US)],
    ['fractional time', [h(1), '', '5.5', TREE, 'x'].join(US)],
  ])('rejects a malformed record: %s', (_label, text) => {
    expect(parseLogRecord(text)).toBeNull();
  });
});

describe('LogParser (streaming)', () => {
  const records = [
    record(h(3), [h(1), h(2)], 30, "Merge branch 'feature'"),
    record(h(2), [h(1)], 20, 'ünïcödé 日本語'),
    record(h(1), [], 10, 'initial'),
  ];
  const stream = Buffer.from(records.map((r) => `${r}\u0000`).join(''), 'utf8');

  it('parses NUL separated records in order', () => {
    expect(parseLog(stream).map((c) => c.hash)).toEqual([h(3), h(2), h(1)]);
  });

  it('gives the same result however the output is cut into chunks', () => {
    const expected = parseLog(stream);
    for (let cut = 0; cut <= stream.length; cut++) {
      const parser = new LogParser();
      const found = [
        ...parser.push(stream.subarray(0, cut)),
        ...parser.push(stream.subarray(cut)),
        ...parser.end(),
      ];
      expect(found, `cut at ${cut}`).toEqual(expected);
    }
  });

  it('survives one byte at a time (multibyte characters split across chunks)', () => {
    const parser = new LogParser();
    const found = [];
    for (const byte of stream) found.push(...parser.push(Buffer.from([byte])));
    found.push(...parser.end());
    expect(found).toEqual(parseLog(stream));
    expect(found[1]?.subject).toBe('ünïcödé 日本語');
  });

  it('flushes a last record that has no terminator', () => {
    const parser = new LogParser();
    const first = parser.push(Buffer.from(records[2] as string));
    expect(first).toEqual([]);
    expect(parser.end().map((c) => c.hash)).toEqual([h(1)]);
  });

  it('skips malformed records and counts them', () => {
    const parser = new LogParser();
    const found = parser.push(
      Buffer.from(`garbage\u0000${records[0]}\u0000${US}${US}\u0000${records[2]}\u0000`),
    );
    expect(found.map((c) => c.hash)).toEqual([h(3), h(1)]);
    expect(parser.skipped).toBe(2);
  });

  it('ignores the empty record at the end', () => {
    const parser = new LogParser();
    expect(parser.push(Buffer.from(`${records[2]}\u0000\u0000`))).toHaveLength(1);
    expect(parser.end()).toEqual([]);
    expect(parser.skipped).toBe(0);
  });

  it('parses nothing from empty output', () => {
    expect(parseLog(Buffer.alloc(0))).toEqual([]);
  });
});
