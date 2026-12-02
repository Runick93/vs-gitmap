// Parser of `git log --topo-order -z --format=%H%x1f%P%x1f%ct%x1f%T%x1f%s`: records end with NUL and
// their fields are separated by 0x1f. Pure; does not import `vscode`.
import type { RawCommit } from '../../shared/types';

export type { RawCommit };

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const SEPARATOR = '\u001f';

export function parseLogRecord(record: string): RawCommit | null {
  const fields = record.split(SEPARATOR);
  if (fields.length !== 5) return null;
  const [hash, parentList, time, tree, subject] = fields as [
    string,
    string,
    string,
    string,
    string,
  ];
  if (!HASH.test(hash) || !HASH.test(tree) || !/^\d+$/.test(time)) return null;
  const parents = parentList === '' ? [] : parentList.split(' ');
  if (!parents.every((parent) => HASH.test(parent))) return null;
  return {
    hash,
    short: hash.slice(0, 7),
    parents,
    committerTime: Number(time),
    subject,
    tree,
    kind: parents.length > 1 ? 'merge' : subject.startsWith('Revert "') ? 'revert' : 'commit',
  };
}

/** Parses the output of `git log` as it arrives, however it is cut into chunks. */
export class LogParser {
  /** Records that were not valid and were left out. */
  skipped = 0;
  private pending: Buffer = Buffer.alloc(0);

  push(chunk: Uint8Array): RawCommit[] {
    this.pending =
      this.pending.length === 0 ? Buffer.from(chunk) : Buffer.concat([this.pending, chunk]);
    const found: RawCommit[] = [];
    let start = 0;
    for (
      let end = this.pending.indexOf(0, start);
      end !== -1;
      end = this.pending.indexOf(0, start)
    ) {
      this.accept(this.pending.toString('utf8', start, end), found);
      start = end + 1;
    }
    this.pending = start === 0 ? this.pending : this.pending.subarray(start);
    return found;
  }

  /** Parses what is left when the output ends without a final terminator. */
  end(): RawCommit[] {
    const found: RawCommit[] = [];
    if (this.pending.length > 0) this.accept(this.pending.toString('utf8'), found);
    this.pending = Buffer.alloc(0);
    return found;
  }

  private accept(record: string, into: RawCommit[]): void {
    if (record === '') return;
    const commit = parseLogRecord(record);
    if (commit) into.push(commit);
    else this.skipped++;
  }
}

export function parseLog(output: Uint8Array): RawCommit[] {
  const parser = new LogParser();
  return [...parser.push(output), ...parser.end()];
}
