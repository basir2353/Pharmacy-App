/**
 * Single-flight + short-lived freshness cache for imperative app-data refreshes.
 * Keeps duplicate mount/focus/foreground requests from hitting the API while
 * preserving caller-visible results and retry-after-failure behavior.
 */

export type SharedRunOptions = {
  /** Skip the task when the same key completed successfully within this window. */
  maxAgeMs?: number;
  /** Ignore the freshness window (still deduplicates an in-flight request). */
  force?: boolean;
};

export type SharedRunResult<T> = {
  value: T;
  /** True when the task ran (or this caller joined the in-flight task). */
  executed: boolean;
};

export type SharedRequestRunner = {
  run<T>(
    key: string,
    task: () => Promise<T>,
    options?: SharedRunOptions,
  ): Promise<SharedRunResult<T>>;
  getFresh<T>(key: string, maxAgeMs: number): { value: T } | undefined;
  markCompleted<T>(key: string, value?: T, at?: number): void;
  clearCompleted(): void;
  isInFlight(key: string): boolean;
  readonly inFlightCount: number;
};

type CompletedEntry = {
  at: number;
  value: unknown;
};

export function createSharedRequestRunner(now: () => number = Date.now): SharedRequestRunner {
  const inFlight = new Map<string, Promise<SharedRunResult<unknown>>>();
  const completed = new Map<string, CompletedEntry>();

  function freshEntry(key: string, maxAgeMs: number): CompletedEntry | undefined {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return undefined;
    const entry = completed.get(key);
    if (!entry) return undefined;
    return now() - entry.at < maxAgeMs ? entry : undefined;
  }

  return {
    run<T>(
      key: string,
      task: () => Promise<T>,
      options: SharedRunOptions = {},
    ): Promise<SharedRunResult<T>> {
      const existing = inFlight.get(key);
      if (existing) return existing as Promise<SharedRunResult<T>>;

      if (!options.force && options.maxAgeMs !== undefined) {
        const entry = freshEntry(key, options.maxAgeMs);
        if (entry) {
          return Promise.resolve({ value: entry.value as T, executed: false });
        }
      }

      const promise: Promise<SharedRunResult<T>> = Promise.resolve()
        .then(task)
        .then((value): SharedRunResult<T> => {
          completed.set(key, { at: now(), value });
          return { value, executed: true };
        })
        .finally(() => {
          if (inFlight.get(key) === (promise as Promise<SharedRunResult<unknown>>)) {
            inFlight.delete(key);
          }
        });
      inFlight.set(key, promise as Promise<SharedRunResult<unknown>>);
      return promise;
    },
    getFresh<T>(key: string, maxAgeMs: number): { value: T } | undefined {
      const entry = freshEntry(key, maxAgeMs);
      return entry ? { value: entry.value as T } : undefined;
    },
    markCompleted<T>(key: string, value?: T, at: number = now()) {
      completed.set(key, { at, value });
    },
    clearCompleted() {
      completed.clear();
    },
    isInFlight(key) {
      return inFlight.has(key);
    },
    get inFlightCount() {
      return inFlight.size;
    },
  };
}
