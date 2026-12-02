// Parser of `git show -s --format=%H%x1f%an%x1f%ae%x1f%ct%x1f%P%x1f%B`: the detail of a commit
// for the strip (FR-026). Pure; does not import `vscode`.
import type { CommitDetail, ParentInfo } from '../../shared/types';

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const SEPARATOR = '\u001f';
const FIELDS_BEFORE_MESSAGE = 5;
const CO_AUTHOR = /^co-authored-by:[ \t]*(.+?)[ \t]*$/i;
const BULLET = /^[-*] /;

/** Format given to `git show` (see contracts/git-commands.md). */
export const DETAIL_FORMAT = '--format=%H%x1f%an%x1f%ae%x1f%ct%x1f%P%x1f%B';

/**
 * Parses the output of `git show -s` with `DETAIL_FORMAT`. `isAvailable` tells whether a parent is
 * part of the map. Returns null if the output is not what was asked for.
 */
export function parseCommitDetail(
  output: string,
  isAvailable: (hash: string) => boolean,
): CommitDetail | null {
  const fields = output.split(SEPARATOR);
  if (fields.length <= FIELDS_BEFORE_MESSAGE) return null;
  const [hash, authorName, authorEmail, time, parentList] = fields as [
    string,
    string,
    string,
    string,
    string,
  ];
  if (!HASH.test(hash) || !/^\d+$/.test(time)) return null;
  const parentHashes = parentList === '' ? [] : parentList.split(' ');
  if (!parentHashes.every((parent) => HASH.test(parent))) return null;

  // The message may contain the separator: everything after the fifth field is the message.
  const raw = fields.slice(FIELDS_BEFORE_MESSAGE).join(SEPARATOR).replace(/\r\n?/g, '\n');
  const coAuthors: string[] = [];
  const kept: string[] = [];
  for (const line of raw.split('\n')) {
    const match = CO_AUTHOR.exec(line);
    if (match?.[1]) coAuthors.push(match[1]);
    else kept.push(line);
  }
  const message = kept.join('\n').replace(/\s+$/, '');
  // Bullets are body lines: the first line is the title.
  const bulletLines = message
    .split('\n')
    .slice(1)
    .filter((line) => BULLET.test(line));

  const parents: ParentInfo[] = parentHashes.map((parent) => ({
    short: parent.slice(0, 7),
    available: isAvailable(parent),
  }));
  return {
    hash,
    authorName,
    authorEmail,
    committerTime: Number(time),
    message,
    bulletLines,
    coAuthors,
    parents,
  };
}
