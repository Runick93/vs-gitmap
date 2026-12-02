// The address and the text of each side of a diff, with no dependency on VS Code (so the unit
// tests can run it). The provider of `gitmap-blob` documents is in `blob-provider.ts`.
import type { ChangedFile } from '../shared/types';

export const BLOB_SCHEME = 'gitmap-blob';
/** The side of an added or a deleted file: an empty document. */
export const EMPTY_SIDE = 'empty';

const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** The query of the address of a side: the repository folder and the id of the object. */
export function blobQuery(repo: string, oid: string): string {
  return new URLSearchParams({ repo, oid }).toString();
}

/** Reads a query written by `blobQuery`; null if it is not one (or the id is not a hash). */
export function parseBlobQuery(query: string): { repo: string; oid: string } | null {
  const params = new URLSearchParams(query);
  const repo = params.get('repo');
  const oid = params.get('oid');
  if (!repo || oid === null) return null;
  if (oid !== EMPTY_SIDE && !OID.test(oid)) return null;
  return { repo, oid };
}

/** The path of the address: the real name of the file, so that the editor picks its language. */
export function blobPath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

/** UTF-8 with replacement characters: other encodings are not detected (R16). */
export function decodeBlobText(bytes: Uint8Array): string {
  const text = new TextDecoder('utf-8', { fatal: false, ignoreBOM: false }).decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** "<file> (<short hash>)", or "<old> → <new> (<short hash>)" for a rename. */
export function diffTitle(file: Pick<ChangedFile, 'path' | 'oldPath'>, short: string): string {
  const name = baseName(file.path);
  const label = file.oldPath === null ? name : `${baseName(file.oldPath)} → ${name}`;
  return `${label} (${short})`;
}
