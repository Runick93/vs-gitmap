// Translation of what `git` reported into the "No Data" state (FR-006). Must not import `vscode`.
import { GitError } from '../git/runner';
import type { VersionCheck } from '../git/version';
import type { NoDataReason } from '../shared/types';

export interface NoData {
  reason: NoDataReason;
  /** Versions for `gitTooOld`. */
  detail?: { required?: string; installed?: string };
}

/** Never throws: what cannot be classified is reported as an unreadable repository. */
export function noDataFromError(error: unknown): NoData {
  if (error instanceof GitError) {
    if (error.reason) return { reason: error.reason };
    if (error.kind === 'spawn') return { reason: 'gitNotFound' };
  }
  return { reason: 'corrupt' };
}

/** `null` when the installed git is new enough. */
export function noDataFromVersion(check: VersionCheck): NoData | null {
  if (check.ok) return null;
  return {
    reason: check.reason,
    detail: { required: check.required, installed: check.installed },
  };
}
