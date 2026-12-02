// Accessibility of the map (FR-044, FR-017, AC-65): what a screen reader is told when the selection
// changes, the names of every control, and the selection ring that does not turn with reduced motion.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  announceSelection,
  ringTime,
  selectionAnnouncement,
  shouldReduceMotion,
} from '../../../src/webview/a11y';
import { buildChrome, type ChromeElements } from '../../../src/webview/chrome';

const SPANISH: Record<string, string> = {
  'Commit {0}: {1}, branch {2}': 'Commit {0}: {1}, rama {2}',
  'Commit {0}: {1}': 'Commit {0}: {1}',
};
const t = (key: string): string => SPANISH[key] ?? key;

describe('selectionAnnouncement', () => {
  it('says the short hash, the title and the branch of the commit', () => {
    expect(selectionAnnouncement({ short: 'a1b2c3d', title: 'Fix typo', branch: 'main' }, t)).toBe(
      'Commit a1b2c3d: Fix typo, rama main',
    );
  });

  it('leaves the branch out when the line of the commit has none', () => {
    expect(selectionAnnouncement({ short: 'a1b2c3d', title: 'Fix typo', branch: null }, t)).toBe(
      'Commit a1b2c3d: Fix typo',
    );
  });
});

describe('announceSelection', () => {
  it('writes the announcement in the live region, and clears it when nothing is selected', () => {
    const live = document.createElement('div');
    announceSelection(live, { short: 'a1b2c3d', title: 'Fix', branch: 'main' }, t);
    expect(live.textContent).toBe('Commit a1b2c3d: Fix, rama main');
    announceSelection(live, null, t);
    expect(live.textContent).toBe('');
  });

  it('writes a title that looks like HTML as text', () => {
    const live = document.createElement('div');
    announceSelection(live, { short: 'a1b2c3d', title: '<img src=x>', branch: null }, t);
    expect(live.querySelector('img')).toBeNull();
    expect(live.textContent).toContain('<img src=x>');
  });
});

describe('the selection ring and reduced motion (AC-65)', () => {
  it('turns with time while there is a selection', () => {
    expect(ringTime(1500, false, true)).toBe(1500);
  });

  it('does not turn when the user asked for reduced motion', () => {
    expect(ringTime(1500, true, true)).toBe(0);
  });

  it('has nothing to turn without a selection', () => {
    expect(ringTime(1500, false, false)).toBe(0);
  });

  it('reduces motion if VS Code says so or if the system does', () => {
    expect(shouldReduceMotion(true, false)).toBe(true);
    expect(shouldReduceMotion(false, true)).toBe(true);
    expect(shouldReduceMotion(false, false)).toBe(false);
  });
});

describe('the frame of the editor (FR-044)', () => {
  let chrome: ChromeElements;
  beforeEach(() => {
    const root = document.createElement('div');
    chrome = buildChrome(root, { t: (key) => key, onRefresh: () => {}, onFit: () => {} });
  });

  it('gives the map a name and the keyboard focus', () => {
    expect(chrome.area.tabIndex).toBe(0);
    expect(chrome.area.getAttribute('aria-label')).toBe('Branch map');
  });

  it('has a polite live region for the selection that is not shown on screen', () => {
    expect(chrome.announcer.getAttribute('aria-live')).toBe('polite');
    expect(chrome.announcer.classList.contains('sr-only')).toBe(true);
  });

  it('names every button and the search field, and the footer announces its state', () => {
    const controls = [...chrome.root.querySelectorAll('button, input')];
    expect(controls.length).toBeGreaterThan(2);
    for (const control of controls) {
      const name = control.getAttribute('aria-label') || control.textContent?.trim();
      expect(name, control.outerHTML).toBeTruthy();
    }
    expect(chrome.footerStatus.getAttribute('aria-live')).toBe('polite');
    expect(chrome.searchStatus.getAttribute('aria-live')).toBe('polite');
  });
});
