// Level of detail by zoom (research R5, provisional value of R16): texts smaller than 6 px
// are not drawn; nodes and edges always are.
import { describe, expect, it } from 'vitest';
import { MIN_TEXT_PX, drawnSize, textVisible } from '../../../src/webview/lod';

describe('level of detail', () => {
  it('hides texts under 6 px of drawn size', () => {
    expect(MIN_TEXT_PX).toBe(6);
    expect(textVisible(12, 0.5)).toBe(true);
    expect(textVisible(12, 0.49)).toBe(false);
    expect(textVisible(12, 0.1)).toBe(false);
  });

  it('shows texts at 100 % and above', () => {
    expect(textVisible(12, 1)).toBe(true);
    expect(textVisible(12, 4)).toBe(true);
  });

  it('computes the drawn size from the base size and the zoom', () => {
    expect(drawnSize(12, 0.25)).toBe(3);
    expect(drawnSize(10, 2)).toBe(20);
  });

  it('decides by the size of each text, so bigger texts survive longer', () => {
    expect(textVisible(24, 0.25)).toBe(true);
    expect(textVisible(11, 0.5)).toBe(false);
  });
});
