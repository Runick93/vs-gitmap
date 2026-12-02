// The watcher groups the burst of events of one git operation into one reading (FR-018): it waits
// for 250 ms of quiet, never more than 600 ms from the first event, and while a `.lock` file is
// present it postpones the reading, up to a limit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncer, waitUntilUnlocked } from '../../../src/watch/debounce';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createDebouncer', () => {
  it('fires once, 250 ms after the last event of a burst', () => {
    const fire = vi.fn();
    const debouncer = createDebouncer(fire, { quietMs: 250, maxWaitMs: 600 });
    debouncer.trigger();
    vi.advanceTimersByTime(100);
    debouncer.trigger();
    vi.advanceTimersByTime(100);
    debouncer.trigger();
    vi.advanceTimersByTime(249);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('fires at most 600 ms after the first event even if the events do not stop', () => {
    const fire = vi.fn();
    const debouncer = createDebouncer(fire, { quietMs: 250, maxWaitMs: 600 });
    debouncer.trigger();
    for (let elapsed = 0; elapsed < 600; elapsed += 100) {
      vi.advanceTimersByTime(100);
      debouncer.trigger();
    }
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('starts a new group after firing', () => {
    const fire = vi.fn();
    const debouncer = createDebouncer(fire, { quietMs: 250, maxWaitMs: 600 });
    debouncer.trigger();
    vi.advanceTimersByTime(250);
    debouncer.trigger();
    vi.advanceTimersByTime(250);
    expect(fire).toHaveBeenCalledTimes(2);
  });

  it('does not fire after cancel or dispose', () => {
    const fire = vi.fn();
    const debouncer = createDebouncer(fire, { quietMs: 250, maxWaitMs: 600 });
    debouncer.trigger();
    debouncer.cancel();
    vi.advanceTimersByTime(1000);
    expect(fire).not.toHaveBeenCalled();
    debouncer.trigger();
    debouncer.dispose();
    vi.advanceTimersByTime(1000);
    expect(fire).not.toHaveBeenCalled();
  });
});

describe('waitUntilUnlocked', () => {
  it('returns at once when there is no lock', async () => {
    const isLocked = vi.fn().mockResolvedValue(false);
    await expect(waitUntilUnlocked(isLocked, { pollMs: 50, capMs: 1000 })).resolves.toBe(true);
    expect(isLocked).toHaveBeenCalledTimes(1);
  });

  it('waits while the lock exists and returns when it disappears', async () => {
    let locked = 3;
    const isLocked = vi.fn(() => Promise.resolve(locked-- > 0));
    const result = waitUntilUnlocked(isLocked, { pollMs: 50, capMs: 1000 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toBe(true);
    expect(isLocked).toHaveBeenCalledTimes(4);
  });

  it('gives up at the limit and says the lock is still there', async () => {
    const isLocked = vi.fn().mockResolvedValue(true);
    const result = waitUntilUnlocked(isLocked, { pollMs: 50, capMs: 300 });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toBe(false);
  });
});
