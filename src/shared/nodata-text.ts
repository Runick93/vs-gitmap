// English text (also the l10n key) that explains each "No Data" reason. `{0}` and `{1}` of the
// git-too-old text are the required and the installed versions. Must not import `vscode`.
import type { NoDataReason } from './types';

export const REASON_TEXT_KEYS: Record<NoDataReason, string> = {
  empty: 'This repository has no commits yet.',
  corrupt: 'The repository is damaged or cannot be read.',
  missing: 'The folder no longer exists.',
  gitNotFound: 'Git was not found. Set the path of the git executable.',
  gitTooOld: 'Git {0} or later is required, but version {1} is installed.',
  reftableUnsupported:
    'This repository uses the reftable reference format, which needs Git 2.45 or later.',
  unsafeDirectory:
    'Git considers this folder unsafe (dubious ownership). Mark it as safe in your Git configuration.',
};

/** Reasons for which the state offers to open the setting of the git path (FR-006). */
export const REASONS_WITH_GIT_SETTINGS: readonly NoDataReason[] = ['gitNotFound', 'gitTooOld'];

/** Replaces `{0}`, `{1}`, ... with the given values. */
export function fillPlaceholders(template: string, values: readonly string[]): string {
  return template.replace(/\{(\d+)\}/g, (match, index: string) => values[Number(index)] ?? match);
}
