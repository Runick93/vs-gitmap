// Contract: specs/001-gitmap-branch-map/contracts/webview-protocol.md
import { describe, expect, it } from 'vitest';
import {
  MAX_COMMITS_PER_BLOCK,
  PROTOCOL_VERSION,
  decodeCommits,
  decodeEdges,
  encodeCommits,
  encodeEdges,
  isCommitHash,
  parseExtensionMessage,
  parseWebviewMessage,
  validateViewState,
} from '../../../src/shared/protocol';
import type { Commit, Edge } from '../../../src/shared/types';

const H1 = 'a'.repeat(40);
const H2 = 'b'.repeat(40);
const H3 = 'c'.repeat(40);
const H64 = 'd'.repeat(64);

function commit(partial: Partial<Commit> & Pick<Commit, 'hash'>): Commit {
  return {
    short: partial.hash.slice(0, 7),
    parents: [],
    committerTime: 1_700_000_000,
    subject: 'subject',
    kind: 'commit',
    x: 0,
    lane: 0,
    lineId: 0,
    ghostOf: null,
    ...partial,
  };
}

const COMMITS: Commit[] = [
  commit({ hash: H1, x: 0, subject: 'initial' }),
  commit({
    hash: H2,
    x: 1,
    parents: [H1],
    subject: 'Revert "initial"',
    kind: 'revert',
    lane: 1,
    lineId: 1,
  }),
  commit({ hash: H3, x: 2, parents: [H2, 'e'.repeat(40)], subject: 'Merge x', kind: 'merge' }),
  commit({ hash: 'f'.repeat(40), x: 2, lane: 2, ghostOf: H3, subject: 'Merge x' }),
];

const EDGES: Edge[] = [
  { from: 1, to: 0, kind: 'first', ghost: false },
  { from: 2, to: 1, kind: 'first', ghost: false },
  { from: 3, to: 2, kind: 'merge', ghost: true },
];

const VIEW_STATE = {
  repoKey: '/tmp/repo',
  zoom: 1.5,
  panX: 10,
  panY: -20,
  selected: H1,
  hiddenBranches: ['feature/a'],
  search: 'fix',
};

const INIT = {
  type: 'init',
  protocolVersion: PROTOCOL_VERSION,
  repo: { name: 'repo', path: '/tmp/repo' },
  theme: 'dark',
  reduceMotion: false,
  stripHeight: 240,
  detailsInPanel: false,
  l10n: { 'No Data': 'Sin datos' },
  state: null,
};

describe('commit hashes', () => {
  it.each([H1, H64, '0123456789abcdef'.repeat(2) + '01234567'])('accepts %s', (hash) => {
    expect(isCommitHash(hash)).toBe(true);
  });

  it.each([
    '',
    'abc',
    'A'.repeat(40),
    'g'.repeat(40),
    'a'.repeat(41),
    'a'.repeat(39),
    '--output=/tmp/x',
    `${H1}\n--exec`,
    `${H1};rm`,
    ' ' + H1,
    null,
    undefined,
    42,
    [H1],
    { toString: () => H1 },
  ])('rejects %j', (value) => {
    expect(isCommitHash(value)).toBe(false);
  });
});

describe('column encoding', () => {
  it('encodes commits as parallel arrays with indexes in place of hashes', () => {
    const columns = encodeCommits(COMMITS);
    expect(columns.hash).toEqual(COMMITS.map((c) => c.hash));
    expect(columns.x).toEqual([0, 1, 2, 2]);
    expect(columns.lane).toEqual([0, 1, 0, 2]);
    expect(columns.lineId).toEqual([0, 1, 0, 0]);
    expect(columns.kind).toEqual([0, 2, 1, 0]);
    expect(columns.time).toEqual(COMMITS.map((c) => c.committerTime));
    expect(columns.subject).toEqual(['initial', 'Revert "initial"', 'Merge x', 'Merge x']);
    expect(columns.parents).toEqual([[], [0], [1, -1], []]);
    expect(columns.ghostOf).toEqual([-1, -1, -1, 2]);
  });

  it('round-trips through decode', () => {
    const decoded = decodeCommits(encodeCommits(COMMITS));
    expect(decoded).toHaveLength(4);
    expect(decoded[2]).toEqual({
      hash: H3,
      short: H3.slice(0, 7),
      x: 2,
      lane: 0,
      lineId: 0,
      kind: 'merge',
      time: 1_700_000_000,
      subject: 'Merge x',
      parents: [1, -1],
      ghostOf: -1,
    });
    expect(decoded[1]?.kind).toBe('revert');
    expect(decoded[3]?.ghostOf).toBe(2);
  });

  it('encodes an empty list', () => {
    expect(decodeCommits(encodeCommits([]))).toEqual([]);
  });

  it('encodes and decodes edges', () => {
    const columns = encodeEdges(EDGES);
    expect(columns).toEqual({ from: [1, 2, 3], to: [0, 1, 2], kind: [0, 0, 1], ghost: [0, 0, 1] });
    expect(decodeEdges(columns)).toEqual(EDGES);
  });
});

describe('webview -> extension validators', () => {
  it.each([
    [{ type: 'ready', protocolVersion: 1 }],
    [{ type: 'requestDetail', hash: H1 }],
    [{ type: 'requestDetail', hash: H64 }],
    [{ type: 'selectCommit', hash: H1 }],
    [{ type: 'selectCommit', hash: null }],
    [{ type: 'openChanges', hash: H1 }],
    [{ type: 'copyHash', hash: H1 }],
    [{ type: 'refresh' }],
    [{ type: 'openGitSettings' }],
    [{ type: 'setStripHeight', height: 240 }],
    [{ type: 'viewState', state: VIEW_STATE }],
    [{ type: 'rendered', ms: 812.5, commits: 5000 }],
    [{ type: 'log', level: 'warn', message: 'something happened' }],
  ])('accepts %j', (message) => {
    expect(parseWebviewMessage(message)).toEqual(message);
  });

  it('drops unknown fields instead of passing them through', () => {
    const parsed = parseWebviewMessage({ type: 'refresh', path: '/etc/passwd', args: ['--exec'] });
    expect(parsed).toEqual({ type: 'refresh' });
  });

  it.each([
    [null],
    [undefined],
    ['ready'],
    [42],
    [true],
    [[]],
    [[{ type: 'ready' }]],
    [{}],
    [{ type: 42 }],
    [{ type: 'unknown' }],
    [{ type: '__proto__' }],
    [{ type: 'constructor' }],
    [{ type: 'toString' }],
    [{ type: 'ready' }],
    [{ type: 'ready', protocolVersion: 0 }],
    [{ type: 'ready', protocolVersion: 1.5 }],
    [{ type: 'ready', protocolVersion: '1' }],
    [{ type: 'requestDetail' }],
    [{ type: 'requestDetail', hash: null }],
    [{ type: 'requestDetail', hash: '--output=/tmp/x' }],
    [{ type: 'requestDetail', hash: `${H1};rm -rf /` }],
    [{ type: 'requestDetail', hash: H1.slice(0, 20) }],
    [{ type: 'requestDetail', hash: [H1] }],
    [{ type: 'selectCommit', hash: 'HEAD' }],
    [{ type: 'selectCommit' }],
    [{ type: 'openChanges', hash: null }],
    [{ type: 'copyHash', hash: '../../x' }],
    [{ type: 'setStripHeight' }],
    [{ type: 'setStripHeight', height: '240' }],
    [{ type: 'setStripHeight', height: Number.NaN }],
    [{ type: 'setStripHeight', height: Number.POSITIVE_INFINITY }],
    [{ type: 'setStripHeight', height: -5 }],
    [{ type: 'setStripHeight', height: 0 }],
    [{ type: 'setStripHeight', height: 1e9 }],
    [{ type: 'setStripHeight', height: 240.5 }],
    [{ type: 'viewState', state: null }],
    [{ type: 'viewState', state: { ...VIEW_STATE, zoom: 99 } }],
    [{ type: 'rendered', ms: -1, commits: 10 }],
    [{ type: 'rendered', ms: 1, commits: -1 }],
    [{ type: 'rendered', ms: 'x', commits: 1 }],
    [{ type: 'log', level: 'fatal', message: 'x' }],
    [{ type: 'log', level: 'info' }],
    [{ type: 'log', level: 'info', message: 'x'.repeat(5000) }],
    [{ type: 'log', level: 'info', message: 42 }],
  ])('rejects %j', (message) => {
    expect(parseWebviewMessage(message)).toBeNull();
  });

  it('rejects truncated JSON-like payloads', () => {
    const complete = JSON.stringify({ type: 'requestDetail', hash: H1 });
    for (let length = 0; length < complete.length - 1; length++) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(complete.slice(0, length));
      } catch {
        continue;
      }
      expect(parseWebviewMessage(parsed)).toBeNull();
    }
  });

  it('is not fooled by __proto__ payloads', () => {
    const hostile = JSON.parse('{"type":"refresh","__proto__":{"polluted":true}}');
    parseWebviewMessage(hostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('view state validator', () => {
  it('accepts a complete state and a state without selection', () => {
    expect(validateViewState(VIEW_STATE)).toEqual(VIEW_STATE);
    expect(validateViewState({ ...VIEW_STATE, selected: null })).toEqual({
      ...VIEW_STATE,
      selected: null,
    });
  });

  it('accepts the zoom limits 0.10 and 4.00', () => {
    expect(validateViewState({ ...VIEW_STATE, zoom: 0.1 })).not.toBeNull();
    expect(validateViewState({ ...VIEW_STATE, zoom: 4 })).not.toBeNull();
  });

  it.each([
    ['zoom below 0.10', { zoom: 0.09 }],
    ['zoom above 4.00', { zoom: 4.01 }],
    ['zoom NaN', { zoom: Number.NaN }],
    ['zoom string', { zoom: '1' }],
    ['panX infinite', { panX: Number.POSITIVE_INFINITY }],
    ['panY string', { panY: '0' }],
    ['selected not a hash', { selected: 'HEAD' }],
    ['hiddenBranches not an array', { hiddenBranches: 'a' }],
    ['hiddenBranches with a number', { hiddenBranches: ['a', 1] }],
    [
      'hiddenBranches too long',
      { hiddenBranches: Array.from({ length: 20_000 }, (_, i) => `b${i}`) },
    ],
    ['hiddenBranches entry too long', { hiddenBranches: ['x'.repeat(5000)] }],
    ['search not a string', { search: 3 }],
    ['search too long', { search: 'x'.repeat(5000) }],
    ['repoKey missing', { repoKey: undefined }],
    ['repoKey too long', { repoKey: 'x'.repeat(10_000) }],
  ])('rejects %s', (_label, patch) => {
    expect(validateViewState({ ...VIEW_STATE, ...patch })).toBeNull();
  });

  it.each([null, undefined, 'state', 3, [], true])('rejects a non-object: %j', (value) => {
    expect(validateViewState(value)).toBeNull();
  });
});

describe('extension -> webview validators', () => {
  it('accepts init and keeps only known fields', () => {
    const parsed = parseExtensionMessage({ ...INIT, extra: 'x' });
    expect(parsed).toEqual(INIT);
  });

  it('accepts init with a saved view state', () => {
    const parsed = parseExtensionMessage({ ...INIT, state: VIEW_STATE });
    expect(parsed).toMatchObject({ type: 'init', state: VIEW_STATE });
  });

  it('keeps an unknown protocolVersion so the webview can show "No Data"', () => {
    const parsed = parseExtensionMessage({ ...INIT, protocolVersion: 99 });
    expect(parsed).toMatchObject({ type: 'init', protocolVersion: 99 });
  });

  it.each(['loading', 'ready', 'updating', 'nodata'])('accepts status %s', (status) => {
    expect(parseExtensionMessage({ type: 'status', status })).toEqual({ type: 'status', status });
  });

  it('accepts a status with reason and detail', () => {
    const message = {
      type: 'status',
      status: 'nodata',
      reason: 'gitTooOld',
      detail: { required: '2.30', installed: '2.20.1' },
    };
    expect(parseExtensionMessage(message)).toEqual(message);
  });

  it('accepts a snapshot block built with the column encoder', () => {
    const message = {
      type: 'snapshot',
      seq: 0,
      first: true,
      commits: encodeCommits(COMMITS),
      edges: encodeEdges(EDGES),
    };
    expect(parseExtensionMessage(message)).toEqual(message);
  });

  it('accepts snapshotEnd', () => {
    const message = {
      type: 'snapshotEnd',
      seq: 1,
      lines: [{ id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 }],
      lanes: [{ index: 0, own: true, label: 'main' }],
      refs: [{ name: 'main', kind: 'branch', target: H1, isHead: true }],
      head: { detached: false, branch: 'main', target: H1 },
      counts: { branches: 1, commits: 4 },
      recenterOnHead: false,
    };
    expect(parseExtensionMessage(message)).toEqual(message);
  });

  it('accepts snapshotEnd without HEAD (a HEAD that is not a commit)', () => {
    const message = {
      type: 'snapshotEnd',
      seq: 0,
      lines: [],
      lanes: [],
      refs: [],
      head: null,
      counts: { branches: 0, commits: 0 },
      recenterOnHead: false,
    };
    expect(parseExtensionMessage(message)).toEqual(message);
    expect(
      parseExtensionMessage({ ...message, head: { detached: 'yes', target: 'x' } }),
    ).toBeNull();
  });

  it('accepts commitDetail, command, setReduceMotion and ping', () => {
    const detail = {
      hash: H1,
      authorName: 'Ada',
      authorEmail: 'ada@example.com',
      committerTime: 1_700_000_000,
      message: 'subject\n\n- one\n- two',
      bulletLines: ['one', 'two'],
      coAuthors: ['Grace <grace@example.com>'],
      parents: [{ short: 'bbbbbbb', available: true }],
    };
    expect(parseExtensionMessage({ type: 'commitDetail', hash: H1, detail })).toEqual({
      type: 'commitDetail',
      hash: H1,
      detail,
    });
    expect(parseExtensionMessage({ type: 'commitDetail', hash: H1, error: 'unreadable' })).toEqual({
      type: 'commitDetail',
      hash: H1,
      error: 'unreadable',
    });
    for (const name of ['fit', 'reset', 'find', 'copyHash', 'openChanges']) {
      expect(parseExtensionMessage({ type: 'command', name })).toEqual({ type: 'command', name });
    }
    expect(parseExtensionMessage({ type: 'setReduceMotion', value: true })).toEqual({
      type: 'setReduceMotion',
      value: true,
    });
    expect(parseExtensionMessage({ type: 'ping', id: 7 })).toEqual({ type: 'ping', id: 7 });
  });

  it.each([
    ['null', null],
    ['string', 'init'],
    ['array', [INIT]],
    ['no type', {}],
    ['unknown type', { type: 'eval', code: 'alert(1)' }],
    ['prototype name', { type: '__proto__' }],
    ['init without repo', { ...INIT, repo: undefined }],
    ['init repo name not a string', { ...INIT, repo: { name: 1, path: '/x' } }],
    ['init with unknown theme', { ...INIT, theme: 'sepia' }],
    ['init with string reduceMotion', { ...INIT, reduceMotion: 'no' }],
    ['init with negative stripHeight', { ...INIT, stripHeight: -1 }],
    ['init with non-string l10n value', { ...INIT, l10n: { a: 1 } }],
    ['init with array l10n', { ...INIT, l10n: ['a'] }],
    ['init with invalid state', { ...INIT, state: { zoom: 'x' } }],
    ['init with fractional version', { ...INIT, protocolVersion: 1.2 }],
    ['status unknown', { type: 'status', status: 'broken' }],
    ['status unknown reason', { type: 'status', status: 'nodata', reason: 'because' }],
    ['status detail not strings', { type: 'status', status: 'nodata', detail: { required: 2 } }],
    ['snapshot without columns', { type: 'snapshot', seq: 0, first: true }],
    [
      'snapshot negative seq',
      {
        type: 'snapshot',
        seq: -1,
        first: true,
        commits: encodeCommits([]),
        edges: encodeEdges([]),
      },
    ],
    [
      'snapshot first not boolean',
      { type: 'snapshot', seq: 0, first: 1, commits: encodeCommits([]), edges: encodeEdges([]) },
    ],
    ['commandd unknown', { type: 'command', name: 'format-disk' }],
    ['commitDetail hostile hash', { type: 'commitDetail', hash: '../x', error: 'x' }],
    ['commitDetail without detail or error', { type: 'commitDetail', hash: H1 }],
    ['setReduceMotion not boolean', { type: 'setReduceMotion', value: 'yes' }],
    ['ping object id', { type: 'ping', id: {} }],
  ])('rejects %s', (_label, message) => {
    expect(parseExtensionMessage(message)).toBeNull();
  });

  describe('hostile snapshot columns', () => {
    const base = () => encodeCommits(COMMITS);
    const wrap = (commits: unknown, edges: unknown = encodeEdges(EDGES)) => ({
      type: 'snapshot',
      seq: 0,
      first: true,
      commits,
      edges,
    });

    it.each([
      ['columns of different length', { ...base(), x: [0, 1] }],
      ['non-integer x', { ...base(), x: [0, 1.5, 2, 2] }],
      ['negative x', { ...base(), x: [0, -1, 2, 2] }],
      ['hostile hash', { ...base(), hash: [H1, '--output=/x', H3, H3] }],
      ['kind out of range', { ...base(), kind: [0, 3, 1, 0] }],
      ['subject not a string', { ...base(), subject: ['a', 'b', 'c', 1] }],
      ['subject too long', { ...base(), subject: ['a', 'b', 'c', 'x'.repeat(20_000)] }],
      ['absurd parent index', { ...base(), parents: [[], [0], [1, 1e9], []] }],
      ['parent index below -1', { ...base(), parents: [[], [0], [1, -2], []] }],
      ['parents not arrays', { ...base(), parents: [0, 0, 0, 0] }],
      ['absurd ghostOf', { ...base(), ghostOf: [-1, -1, -1, 1e9] }],
      ['time as string', { ...base(), time: ['1', '2', '3', '4'] }],
      ['missing column', (({ subject: _subject, ...rest }) => rest)(base())],
      ['array instead of object', []],
      ['null', null],
    ])('rejects commits with %s', (_label, commits) => {
      expect(parseExtensionMessage(wrap(commits))).toBeNull();
    });

    it.each([
      ['absurd edge index', { from: [1], to: [1e9], kind: [0], ghost: [0] }],
      ['edge kind out of range', { from: [1], to: [0], kind: [2], ghost: [0] }],
      ['edge columns of different length', { from: [1, 2], to: [0], kind: [0], ghost: [0] }],
      ['edge negative index', { from: [-1], to: [0], kind: [0], ghost: [0] }],
    ])('rejects edges with %s', (_label, edges) => {
      expect(parseExtensionMessage(wrap(base(), edges))).toBeNull();
    });

    it('rejects a block above the maximum size', () => {
      const size = MAX_COMMITS_PER_BLOCK + 1;
      const commits = Array.from({ length: size }, (_, i) =>
        commit({ hash: i.toString(16).padStart(40, '0'), x: i }),
      );
      expect(parseExtensionMessage(wrap(encodeCommits(commits), encodeEdges([])))).toBeNull();
    });

    it('accepts a block of exactly the maximum size', () => {
      const commits = Array.from({ length: MAX_COMMITS_PER_BLOCK }, (_, i) =>
        commit({ hash: i.toString(16).padStart(40, '0'), x: i }),
      );
      expect(parseExtensionMessage(wrap(encodeCommits(commits), encodeEdges([])))).not.toBeNull();
    });
  });

  it('is not fooled by __proto__ in l10n or in the message', () => {
    const hostile = JSON.parse(
      '{"type":"init","protocolVersion":1,"repo":{"name":"r","path":"/p"},"theme":"dark","reduceMotion":false,"stripHeight":240,"l10n":{"__proto__":"x","polluted":"y"},"state":null,"__proto__":{"polluted":true}}',
    );
    const parsed = parseExtensionMessage(hostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    if (parsed && parsed.type === 'init') {
      expect(Object.getPrototypeOf(parsed.l10n)).not.toBe(Object.prototype);
    }
  });
});

describe('branches of the "Branches" view (RF-34, RF-40)', () => {
  const good = {
    type: 'branches',
    items: [
      { name: 'main', color: '#60a5fa' },
      { name: 'feat/x', color: '#F472B6' },
    ],
    hidden: ['feat/x'],
    merge: '#24d2a0',
  };

  it('accepts the list of branches, their colours and the hidden ones from the webview', () => {
    expect(parseWebviewMessage(good)).toEqual(good);
  });

  it('refuses a colour that is not #rrggbb, so that it can never reach an icon as markup', () => {
    for (const color of ['red', '#fff', 'url(x)', '#12345g', '#60a5fa"/><script>']) {
      const bad = { ...good, items: [{ name: 'main', color }] };
      expect(parseWebviewMessage(bad), color).toBeNull();
    }
    expect(parseWebviewMessage({ ...good, merge: 'blue' })).toBeNull();
  });

  it('refuses malformed lists', () => {
    expect(parseWebviewMessage({ ...good, items: 'main' })).toBeNull();
    expect(parseWebviewMessage({ ...good, hidden: [1] })).toBeNull();
    expect(parseWebviewMessage({ ...good, items: [{ color: '#60a5fa' }] })).toBeNull();
  });

  it('sends the webview the order to hide or show a branch', () => {
    expect(parseExtensionMessage({ type: 'toggleBranch', name: 'main' })).toEqual({
      type: 'toggleBranch',
      name: 'main',
    });
    expect(parseExtensionMessage({ type: 'toggleBranch' })).toBeNull();
    expect(parseExtensionMessage({ type: 'toggleBranch', name: 3 })).toBeNull();
  });
});

describe('details of the commit in the panel (RF-47)', () => {
  const commit = {
    hash: H1,
    short: H1.slice(0, 7),
    kind: 'merge',
    branch: 'main',
    title: 'Merge pull request',
    refs: [{ name: 'main', kind: 'branch' }],
    parents: [
      { short: 'abc1234', available: true },
      { short: '…', available: false },
    ],
  };

  it('tells the webview whether the details are in the panel, false when it is not said', () => {
    const { detailsInPanel: _unsaid, ...withoutIt } = INIT;
    void _unsaid;
    expect(parseExtensionMessage(withoutIt)).toMatchObject({ detailsInPanel: false });
    expect(parseExtensionMessage({ ...INIT, detailsInPanel: true })).toMatchObject({
      detailsInPanel: true,
    });
    expect(parseExtensionMessage({ ...INIT, detailsInPanel: 'yes' })).toBeNull();
  });

  it('accepts the commit selected in the map, or none', () => {
    expect(parseWebviewMessage({ type: 'selection', commit })).toEqual({
      type: 'selection',
      commit,
    });
    expect(parseWebviewMessage({ type: 'selection', commit: null })).toEqual({
      type: 'selection',
      commit: null,
    });
  });

  it('refuses a selection that is not well formed', () => {
    for (const bad of [
      { ...commit, hash: 'nothex' },
      { ...commit, kind: 'other' },
      { ...commit, refs: [{ name: 'x', kind: 'remote' }] },
      { ...commit, parents: [{ short: 1, available: true }] },
      { ...commit, branch: 3 },
      'text',
    ]) {
      expect(parseWebviewMessage({ type: 'selection', commit: bad })).toBeNull();
    }
  });

  it('sends the view of the panel the commit to show and its texts', () => {
    expect(parseExtensionMessage({ type: 'detailsShow', commit })).toEqual({
      type: 'detailsShow',
      commit,
    });
    expect(parseExtensionMessage({ type: 'detailsShow', commit: null })).toEqual({
      type: 'detailsShow',
      commit: null,
    });
    expect(
      parseExtensionMessage({ type: 'detailsInit', l10n: { 'No selection': 'Sin selección' } }),
    ).toEqual({
      type: 'detailsInit',
      l10n: { 'No selection': 'Sin selección' },
    });
    expect(parseExtensionMessage({ type: 'detailsInit' })).toBeNull();
  });
});

describe('goToBranch (RF-50)', () => {
  it('tells the webview which branch to go to', () => {
    expect(parseExtensionMessage({ type: 'goToBranch', name: 'feature/x' })).toEqual({
      type: 'goToBranch',
      name: 'feature/x',
    });
    expect(parseExtensionMessage({ type: 'goToBranch' })).toBeNull();
    expect(parseExtensionMessage({ type: 'goToBranch', name: '' })).toBeNull();
    expect(parseExtensionMessage({ type: 'goToBranch', name: 3 })).toBeNull();
  });
});
