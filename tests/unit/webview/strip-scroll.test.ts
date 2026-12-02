// Scrolling of the message of the strip (FR-026, AC-63): when the message does not fit, it is the
// message that moves and not the other cards; another commit starts again from the top.
import { beforeEach, describe, expect, it } from 'vitest';
import type { CommitDetail } from '../../../src/shared/types';
import { buildStrip, type Strip, type StripCommit } from '../../../src/webview/strip';

const longMessage = ['Title', '', ...Array.from({ length: 80 }, (_, i) => `- line ${i}`)].join(
  '\n',
);

function commit(n: number): StripCommit {
  const hash = n.toString(16).padStart(40, '0');
  return {
    hash,
    short: hash.slice(0, 7),
    kind: 'commit',
    branch: 'main',
    title: `Commit ${n}`,
    refs: [],
    parents: [],
  };
}

function detail(of: StripCommit, message = longMessage): CommitDetail {
  return {
    hash: of.hash,
    authorName: 'Ada',
    authorEmail: 'ada@example.com',
    committerTime: 1_700_000_000,
    message,
    bulletLines: [],
    coAuthors: [],
    parents: [],
  };
}

let strip: Strip;

beforeEach(() => {
  document.body.replaceChildren();
  strip = buildStrip({
    t: (key) => key,
    formatDate: () => 'some date',
    onCopyHash: () => undefined,
    onViewChanges: () => undefined,
  });
  document.body.append(strip.element);
});

describe('scroll of the message', () => {
  it('has its own scrolling area for the message, apart from the other cards', () => {
    const first = commit(1);
    strip.show(first);
    strip.setDetail(detail(first));
    const message = strip.element.querySelector('[data-part="message"]');
    expect(message).toBe(strip.message);
    // The cards of the header and of the table are not inside of what scrolls.
    for (const part of ['header', 'table']) {
      const card = strip.element.querySelector(`[data-part="${part}"]`);
      expect(card, part).not.toBeNull();
      expect(strip.message.contains(card)).toBe(false);
      expect(card?.contains(strip.message)).toBe(false);
    }
  });

  it('scrolls the message and keeps it where it was while the detail of the same commit arrives', () => {
    const first = commit(1);
    strip.show(first);
    strip.message.scrollTop = 120;
    strip.setDetail(detail(first));
    // The commit is still the same one, so the reader does not lose their place.
    expect(strip.message.scrollTop).toBe(120);
    strip.show(first);
    expect(strip.message.scrollTop).toBe(120);
  });

  it('starts from the top when another commit is selected', () => {
    const first = commit(1);
    const second = commit(2);
    strip.show(first);
    strip.setDetail(detail(first));
    strip.message.scrollTop = 200;
    strip.show(second);
    expect(strip.message.scrollTop).toBe(0);
  });

  it('starts from the top after a deselection', () => {
    const first = commit(1);
    strip.show(first);
    strip.message.scrollTop = 40;
    strip.show(null);
    strip.show(first);
    expect(strip.message.scrollTop).toBe(0);
  });
});
