// Height of the strip (FR-042, AC-61): starts at 240, never below 210, never leaves the map with
// less than 200, and in a low editor it shrinks to 210 without changing the height chosen.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STRIP_HEIGHT,
  MIN_MAP_HEIGHT,
  MIN_STRIP_HEIGHT,
  dragStripHeight,
  maxStripHeight,
  shownStripHeight,
} from '../../../src/webview/strip-height';

describe('strip height', () => {
  it('uses the documented limits', () => {
    expect(DEFAULT_STRIP_HEIGHT).toBe(240);
    expect(MIN_STRIP_HEIGHT).toBe(210);
    expect(MIN_MAP_HEIGHT).toBe(200);
  });

  it('allows at most what leaves 200 px to the map', () => {
    // 700 px between the bar and the footer: 500 for the strip.
    expect(maxStripHeight(700)).toBe(500);
    expect(maxStripHeight(450)).toBe(250);
  });

  it('never allows less than the minimum, even in a very low editor', () => {
    expect(maxStripHeight(300)).toBe(MIN_STRIP_HEIGHT);
    expect(maxStripHeight(0)).toBe(MIN_STRIP_HEIGHT);
  });

  describe('dragging the top edge', () => {
    it('grows when the edge goes up and shrinks when it goes down', () => {
      expect(dragStripHeight({ startHeight: 240, startY: 500, y: 450, available: 900 })).toBe(290);
      expect(dragStripHeight({ startHeight: 240, startY: 500, y: 520, available: 900 })).toBe(220);
    });

    it('does not go below 210', () => {
      expect(dragStripHeight({ startHeight: 240, startY: 500, y: 900, available: 900 })).toBe(210);
    });

    it('does not leave the map with less than 200', () => {
      expect(dragStripHeight({ startHeight: 240, startY: 500, y: -900, available: 600 })).toBe(400);
    });

    it('rounds to whole pixels', () => {
      expect(dragStripHeight({ startHeight: 240, startY: 500, y: 450.4, available: 900 })).toBe(
        290,
      );
    });
  });

  describe('what is shown', () => {
    it('is the chosen height when there is room', () => {
      expect(shownStripHeight(300, 900)).toBe(300);
    });

    it('shrinks in a low editor, down to 210, and the chosen height is untouched', () => {
      const chosen = 400;
      expect(shownStripHeight(chosen, 500)).toBe(300);
      expect(shownStripHeight(chosen, 400)).toBe(210);
      expect(shownStripHeight(chosen, 100)).toBe(210);
      // Back in a tall editor the strip comes back to what was chosen.
      expect(shownStripHeight(chosen, 900)).toBe(400);
    });

    it('never goes below 210 even if the saved value is lower', () => {
      expect(shownStripHeight(50, 900)).toBe(210);
    });
  });
});
