// Reads the content of one side of a diff, with `git cat-file blob` (no filters, no `textconv`).
// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md (`Contenido`).
import type { RunFn } from './refs';
import { runGit, type RunGitOptions } from './runner';

const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** The bytes of the blob `oid`. Throws if it is not an object id or if `git` fails. */
export async function readBlob(
  oid: string,
  options: RunGitOptions & { run?: RunFn },
): Promise<Buffer> {
  // An id that is not a hash could be taken for an option or a revision expression.
  if (!OID.test(oid)) throw new Error('not an object id');
  const run = options.run ?? runGit;
  const { run: _run, ...git } = options;
  return (await run(['cat-file', 'blob', oid], git)).stdout;
}
