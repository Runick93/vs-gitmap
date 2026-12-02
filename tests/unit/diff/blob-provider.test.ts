// What the read-only provider of `gitmap-blob` documents is made of: the address of each side of
// a diff and the decoding of its text (FR-027, R16). The provider itself is covered by the
// integration tests, which run inside VS Code.
import { describe, expect, it } from 'vitest';
import {
  BLOB_SCHEME,
  EMPTY_SIDE,
  blobPath,
  decodeBlobText,
  parseBlobQuery,
  blobQuery,
  diffTitle,
} from '../../../src/diff/blob-text';

const OID = 'a'.repeat(40);

describe('the address of a side', () => {
  it('uses its own scheme', () => {
    expect(BLOB_SCHEME).toBe('gitmap-blob');
  });

  it('writes and reads the repository and the object id', () => {
    const query = blobQuery('/home/ana/my repo', OID);
    expect(parseBlobQuery(query)).toEqual({ repo: '/home/ana/my repo', oid: OID });
  });

  it('reads the empty side of an added or deleted file', () => {
    expect(parseBlobQuery(blobQuery('/r', EMPTY_SIDE))).toEqual({ repo: '/r', oid: EMPTY_SIDE });
  });

  it('refuses an object id that is not a hash (it could be an option)', () => {
    for (const oid of ['--help', 'HEAD', 'a'.repeat(39), `${OID}0`, '', 'A'.repeat(40)]) {
      expect(parseBlobQuery(`repo=%2Fr&oid=${encodeURIComponent(oid)}`)).toBeNull();
    }
  });

  it('refuses a query without a repository or with extra noise', () => {
    expect(parseBlobQuery(`oid=${OID}`)).toBeNull();
    expect(parseBlobQuery('')).toBeNull();
    expect(parseBlobQuery('not a query')).toBeNull();
  });

  it('keeps the real file name in the path, so the editor picks the language', () => {
    expect(blobPath('src/app/main.rs')).toBe('/src/app/main.rs');
    expect(blobPath('/odd/leading')).toBe('/odd/leading');
  });
});

describe('the text of a side', () => {
  it('decodes UTF-8', () => {
    expect(decodeBlobText(Buffer.from('café ñandú\n', 'utf8'))).toBe('café ñandú\n');
  });

  it('does not fail on text that is not UTF-8: it uses replacement characters', () => {
    const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
    expect(decodeBlobText(latin1)).toBe('caf�\n');
  });

  it('shows an empty side as an empty document', () => {
    expect(decodeBlobText(Buffer.alloc(0))).toBe('');
  });

  it('drops a byte order mark so that both sides compare', () => {
    expect(decodeBlobText(Buffer.from([0xef, 0xbb, 0xbf, 0x68, 0x69]))).toBe('hi');
  });
});

describe('the title of the diff (FR-027)', () => {
  it('is the file name and the short hash', () => {
    expect(diffTitle({ path: 'src/app/main.rs', oldPath: null }, '1a2b3c4')).toBe(
      'main.rs (1a2b3c4)',
    );
  });

  it('shows both names of a rename', () => {
    expect(diffTitle({ path: 'src/b.rs', oldPath: 'lib/a.rs' }, '1a2b3c4')).toBe(
      'a.rs → b.rs (1a2b3c4)',
    );
  });
});
