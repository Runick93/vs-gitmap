// Parsers of `git for-each-ref refs/heads refs/tags --format=%(refname)%00%(objectname)%00%(*objectname)`
// and of HEAD. Only local branches and tags are kept: remote branches are never graphed (FR-013).
import type { HeadInfo, Ref } from '../../shared/types';

const OBJECT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const BRANCH_PREFIX = 'refs/heads/';
const TAG_PREFIX = 'refs/tags/';

export function parseRefs(stdout: string, head: HeadInfo | null = null): Ref[] {
  const refs: Ref[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (line === '') continue;
    const fields = line.split('\u0000');
    if (fields.length !== 3) continue;
    const [refname, object, peeled] = fields as [string, string, string];
    if (!OBJECT.test(object) || (peeled !== '' && !OBJECT.test(peeled))) continue;

    if (refname.startsWith(BRANCH_PREFIX)) {
      const name = refname.slice(BRANCH_PREFIX.length);
      if (name === '') continue;
      refs.push({
        name,
        kind: 'branch',
        target: object,
        isHead: head !== null && !head.detached && head.branch === name,
      });
    } else if (refname.startsWith(TAG_PREFIX)) {
      const name = refname.slice(TAG_PREFIX.length);
      if (name === '') continue;
      // An annotated tag has a tag object; `*objectname` is the commit it points to.
      refs.push({ name, kind: 'tag', target: peeled === '' ? object : peeled, isHead: false });
    }
  }
  if (head?.detached) refs.push({ name: 'HEAD', kind: 'head', target: head.target, isHead: true });
  return refs;
}

/**
 * HEAD from `git rev-parse --verify HEAD` and `git symbolic-ref -q HEAD` (null when it fails,
 * which means a detached HEAD). Null when HEAD does not point to a commit.
 */
export function parseHead(revParse: string, symbolicRef: string | null): HeadInfo | null {
  const target = revParse.trim();
  if (!OBJECT.test(target)) return null;
  const symbolic = symbolicRef?.trim() ?? '';
  if (symbolic.startsWith(BRANCH_PREFIX) && symbolic.length > BRANCH_PREFIX.length) {
    return { detached: false, branch: symbolic.slice(BRANCH_PREFIX.length), target };
  }
  return { detached: true, target };
}
