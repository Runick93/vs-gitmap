// Small helpers to describe histories in the graph tests.
import type { HeadInfo, RawCommit, Ref } from '../../../src/shared/types';

export const h = (n: number): string => n.toString(16).padStart(40, '0');

/** A commit `n` with the given parents (numbers). The title and the date are optional. */
export function c(n: number, parents: number[], subject = `commit ${n}`, time = n): RawCommit {
  return {
    hash: h(n),
    short: h(n).slice(0, 7),
    parents: parents.map(h),
    committerTime: time,
    subject,
    kind: parents.length > 1 ? 'merge' : subject.startsWith('Revert "') ? 'revert' : 'commit',
  };
}

export const branch = (name: string, tip: number, isHead = false): Ref => ({
  name,
  kind: 'branch',
  target: h(tip),
  isHead,
});

export const onBranch = (name: string, tip: number): HeadInfo => ({
  detached: false,
  branch: name,
  target: h(tip),
});

export const detachedAt = (tip: number): HeadInfo => ({ detached: true, target: h(tip) });

/** The index of commit `n` in an oldest-first list. */
export const indexOfCommit = (oldestFirst: readonly RawCommit[], n: number): number =>
  oldestFirst.findIndex((commit) => commit.hash === h(n));
