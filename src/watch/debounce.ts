// Grouping of the change events of one git operation (FR-018, research R9). Must not import
// `vscode`.

export interface DebounceOptions {
  /** Quiet time after the last event before firing. */
  quietMs: number;
  /** Longest wait from the first event of a group, however many events follow. */
  maxWaitMs: number;
}

export interface Debouncer {
  trigger(): void;
  /** Drops the group that is waiting, if any. */
  cancel(): void;
  dispose(): void;
}

/** Fires `fire` once per burst of `trigger` calls. */
export function createDebouncer(fire: () => void, options: DebounceOptions): Debouncer {
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let max: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const clear = (): void => {
    if (quiet !== undefined) clearTimeout(quiet);
    if (max !== undefined) clearTimeout(max);
    quiet = undefined;
    max = undefined;
  };
  const run = (): void => {
    clear();
    if (!disposed) fire();
  };

  return {
    trigger(): void {
      if (disposed) return;
      if (quiet !== undefined) clearTimeout(quiet);
      quiet = setTimeout(run, options.quietMs);
      max ??= setTimeout(run, options.maxWaitMs);
    },
    cancel: clear,
    dispose(): void {
      disposed = true;
      clear();
    },
  };
}

export interface UnlockOptions {
  pollMs: number;
  /** Longest total wait. */
  capMs: number;
}

/**
 * Waits while `isLocked` says a `.lock` file is present, so that a reading does not start in the
 * middle of an operation. Resolves true when the lock is gone, false when the limit was reached.
 */
export async function waitUntilUnlocked(
  isLocked: () => Promise<boolean>,
  options: UnlockOptions,
): Promise<boolean> {
  let waited = 0;
  for (;;) {
    if (!(await isLocked())) return true;
    if (waited >= options.capMs) return false;
    await new Promise<void>((resolve) => setTimeout(resolve, options.pollMs));
    waited += options.pollMs;
  }
}
