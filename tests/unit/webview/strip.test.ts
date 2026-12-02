// What the strip shows of a commit (FR-026, AC-35, AC-36, AC-37, AC-50): hash, branch, kind,
// message with bullets, co-authors apart, author, committer date, branches and tags, parents.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { CommitDetail } from '../../../src/shared/types';
import { buildStrip, type Strip, type StripCommit } from '../../../src/webview/strip';

const HASH = 'abcdef1234567890abcdef1234567890abcdef12';
const PARENT = 'f'.repeat(40);

function known(over: Partial<StripCommit> = {}): StripCommit {
  return {
    hash: HASH,
    short: HASH.slice(0, 7),
    kind: 'commit',
    branch: 'feature/login',
    title: 'Add login',
    refs: [
      { name: 'feature/login', kind: 'branch' },
      { name: 'v1.0', kind: 'tag' },
    ],
    parents: [{ short: PARENT.slice(0, 7), available: true }],
    ...over,
  };
}

function loaded(over: Partial<CommitDetail> = {}): CommitDetail {
  return {
    hash: HASH,
    authorName: 'Ada Lovelace',
    authorEmail: 'ada@example.com',
    committerTime: 1_700_000_000,
    message: 'Add login\n\nExplains the change.\n- first point\n* second point',
    bulletLines: ['- first point', '* second point'],
    coAuthors: ['Grace Hopper <grace@example.com>'],
    parents: [{ short: PARENT.slice(0, 7), available: true }],
    ...over,
  };
}

let strip: Strip;
let onCopyHash: Mock<(hash: string) => void>;
let onViewChanges: Mock<(hash: string) => void>;

const text = (selector: string): string =>
  strip.element.querySelector(selector)?.textContent?.trim() ?? '';
const row = (name: string): string => text(`[data-row="${name}"]`);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
  onCopyHash = vi.fn<(hash: string) => void>();
  onViewChanges = vi.fn<(hash: string) => void>();
  strip = buildStrip({
    t: (key) => key,
    formatDate: (seconds) => `date ${seconds}`,
    onCopyHash,
    onViewChanges,
  });
  document.body.append(strip.element);
});

afterEach(() => vi.useRealTimers());

describe('without a selection', () => {
  it('says so and leaves the button disabled', () => {
    expect(strip.element.textContent).toContain('No selection');
    const button = strip.element.querySelector<HTMLButtonElement>('[data-action="view-changes"]');
    expect(button?.disabled).toBe(true);
  });

  it('goes back to that state when the commit is deselected', () => {
    strip.show(known());
    strip.show(null);
    expect(strip.element.textContent).toContain('No selection');
    expect(
      strip.element.querySelector<HTMLButtonElement>('[data-action="view-changes"]')?.disabled,
    ).toBe(true);
  });
});

describe('with a commit selected', () => {
  it('shows right away what the map already knows (AC-35)', () => {
    strip.show(known());
    expect(text('[data-part="hash"]')).toBe(HASH.slice(0, 7));
    expect(row('hash')).toContain(HASH);
    expect(text('[data-part="branch"]')).toBe('feature/login');
    expect(text('[data-part="kind"]')).toBe('Commit');
    expect(text('[data-part="message"]')).toContain('Add login');
    expect(row('refs')).toContain('feature/login');
    expect(row('refs')).toContain('v1.0');
    expect(row('parents')).toContain(PARENT.slice(0, 7));
    expect(
      strip.element.querySelector<HTMLButtonElement>('[data-action="view-changes"]')?.disabled,
    ).toBe(false);
  });

  it('completes the rest when the detail arrives (AC-35, AC-37)', () => {
    strip.show(known());
    strip.setDetail(loaded());
    expect(row('author')).toContain('Ada Lovelace');
    expect(row('author')).toContain('ada@example.com');
    expect(row('date')).toContain('date 1700000000');
    expect(row('coauthors')).toContain('Grace Hopper <grace@example.com>');
  });

  it('draws the lines that start with "- " or "* " as bullets and not the co-author line (AC-37)', () => {
    strip.show(known());
    strip.setDetail(
      loaded({ message: 'Add login\n\nIntro\n- first point\n* second point\n\nlast words' }),
    );
    const items = [...strip.message.querySelectorAll('li')].map((item) => item.textContent);
    expect(items).toEqual(['first point', 'second point']);
    expect(strip.message.textContent).toContain('Intro');
    expect(strip.message.textContent).toContain('last words');
    expect(strip.message.textContent).not.toContain('Co-authored-by');
  });

  it('does not show a row of co-authors when there are none', () => {
    strip.show(known());
    strip.setDetail(loaded({ coAuthors: [] }));
    expect(strip.element.querySelector('[data-row="coauthors"]')).toBeNull();
  });

  it('never interprets the message as HTML', () => {
    strip.show(known());
    strip.setDetail(loaded({ message: '<img src=x onerror=alert(1)>\n\n- <b>bold</b>' }));
    expect(strip.element.querySelector('img')).toBeNull();
    expect(strip.element.querySelector('b')).toBeNull();
    expect(strip.message.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('ignores a detail that belongs to another commit', () => {
    strip.show(known());
    strip.setDetail(loaded({ hash: '1'.repeat(40), authorName: 'Someone else' }));
    expect(row('author')).not.toContain('Someone else');
  });

  it('marks a merge and a revert', () => {
    strip.show(known({ kind: 'merge' }));
    expect(text('[data-part="kind"]')).toBe('Merge');
    strip.show(known({ kind: 'revert', hash: '2'.repeat(40) }));
    expect(text('[data-part="kind"]')).toBe('Revert');
  });

  it('shows no branch for a commit of a line without a branch (AC-50)', () => {
    strip.show(known({ branch: null }));
    expect(strip.element.querySelector('[data-part="branch"]')).toBeNull();
  });

  it('says "Initial commit" when there is no parent (AC-35)', () => {
    strip.show(known({ parents: [] }));
    expect(row('parents')).toContain('Initial commit');
  });

  it('lists the parents of a merge', () => {
    strip.show(
      known({
        kind: 'merge',
        parents: [
          { short: PARENT.slice(0, 7), available: true },
          { short: '1234567', available: true },
        ],
      }),
    );
    expect(row('parents')).toContain(PARENT.slice(0, 7));
    expect(row('parents')).toContain('1234567');
  });
});

describe('copying the hash (AC-36)', () => {
  it('asks to copy the full hash and says "Hash copied" for a few seconds', () => {
    strip.show(known());
    const chip = strip.element.querySelector<HTMLButtonElement>('[data-part="hash"]');
    chip?.click();
    expect(onCopyHash).toHaveBeenCalledExactlyOnceWith(HASH);
    expect(chip?.textContent).toContain('Hash copied');
    vi.advanceTimersByTime(5000);
    expect(chip?.textContent?.trim()).toBe(HASH.slice(0, 7));
  });

  it('does not keep the notice when another commit is selected', () => {
    strip.show(known());
    strip.element.querySelector<HTMLButtonElement>('[data-part="hash"]')?.click();
    strip.show(known({ hash: '3'.repeat(40), short: '3333333' }));
    expect(text('[data-part="hash"]')).toBe('3333333');
  });
});

describe('view changes', () => {
  it('asks for the changes of the selected commit', () => {
    strip.show(known());
    strip.element.querySelector<HTMLButtonElement>('[data-action="view-changes"]')?.click();
    expect(onViewChanges).toHaveBeenCalledExactlyOnceWith(HASH);
  });
});

describe('notices of the strip', () => {
  it('warns when the detail could not be read and keeps what the map knows (AC-36)', () => {
    strip.show(known());
    strip.setError('Could not read the commit details.');
    const notice = strip.element.querySelector('[data-part="notice"]');
    expect(notice?.textContent).toContain('Could not read the commit details.');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(text('[data-part="hash"]')).toBe(HASH.slice(0, 7));
    expect(text('[data-part="message"]')).toContain('Add login');
  });

  it('clears the notice when another commit is selected', () => {
    strip.show(known());
    strip.setError('Could not read the commit details.');
    strip.show(known({ hash: '4'.repeat(40), short: '4444444' }));
    expect(strip.element.querySelector('[data-part="notice"]')?.textContent ?? '').toBe('');
  });

  it('warns about a parent that is not on the map', () => {
    strip.show(known());
    strip.setDetail(loaded({ parents: [{ short: PARENT.slice(0, 7), available: false }] }));
    expect(row('parents')).toContain(PARENT.slice(0, 7));
    expect(strip.element.querySelector('[data-part="notice"]')?.textContent).toContain(
      'Parent not available on the map',
    );
  });
});
