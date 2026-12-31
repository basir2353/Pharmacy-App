/** Sequential API failover with real request cancellation and bounded timeouts. */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type RequestFailoverOptions = {
  bases: string[];
  path: string;
  init: RequestInit;
  headers: Headers;
  timeoutMs: number;
  fetchFn?: FetchLike;
  timeoutForBase?: (base: string, requestedTimeoutMs: number) => number;
  onBaseAccepted?: (base: string) => void;
  shouldClearSession?: () => boolean;
  onUnauthorized?: () => void | Promise<void>;
};

export function isTransportFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('failed to connect') ||
    message.includes('network error') ||
    message.includes('api timeout') ||
    message.includes('the internet connection appears to be offline')
  );
}

function normalizeBase(base: string) {
  return base.trim().replace(/\/+$/, '');
}

/**
 * Preserve configured candidate order, but move a still-configured last-known-good
 * host to the front. Never add a host outside the configured candidate list.
 */
export function orderApiCandidates(
  candidates: string[],
  lastKnownGoodBase?: string | null,
): string[] {
  const ordered: string[] = [];
  for (const candidate of candidates) {
    const base = normalizeBase(candidate);
    if (base && !ordered.includes(base)) ordered.push(base);
  }
  const preferred = lastKnownGoodBase ? normalizeBase(lastKnownGoodBase) : '';
  if (preferred) {
    const index = ordered.indexOf(preferred);
    if (index > 0) {
      ordered.splice(index, 1);
      ordered.unshift(preferred);
    }
  }
  return ordered;
}

export async function fetchWithTimeout(
  base: string,
  path: string,
  init: RequestInit,
  headers: Headers,
  timeoutMs: number,
  fetchFn: FetchLike = fetch,
): Promise<Response> {
  const url = `${base}${path}`;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error(`API timeout (${url})`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      fetchFn(url, { ...init, headers, signal: controller.signal }),
      timeout,
    ]);
  } catch (error) {
    if (timedOut) throw new Error(`API timeout (${url})`);
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function requestWithFailover<T = any>({
  bases,
  path,
  init,
  headers,
  timeoutMs,
  fetchFn = fetch,
  timeoutForBase = (_base, requestedTimeoutMs) => requestedTimeoutMs,
  onBaseAccepted,
  shouldClearSession,
  onUnauthorized,
}: RequestFailoverOptions): Promise<T> {
  let lastError: unknown;

  for (let index = 0; index < bases.length; index += 1) {
    const base = bases[index]!;
    try {
      const response = await fetchWithTimeout(
        base,
        path,
        init,
        headers,
        timeoutForBase(base, timeoutMs),
        fetchFn,
      );
      if (!response.ok) {
        let message = `Request failed (${response.status})`;
        let code: string | undefined;
        let parsedJson = false;
        try {
          const payload = (await response.json()) as { message?: string; code?: string };
          parsedJson = true;
          if (payload.message) message = payload.message;
          code = payload.code;
        } catch {
          message = `Request failed (${response.status})`;
        }
        // Production or a stale host can answer unmatched routes with an HTML 404.
        // Try the next API candidate instead of surfacing "Request failed (404)".
        if (response.status === 404 && !parsedJson && index < bases.length - 1) {
          lastError = new Error(message);
          continue;
        }
        onBaseAccepted?.(base);
        const error = new Error(message) as Error & { status: number; code?: string };
        error.status = response.status;
        error.code = code;
        if (response.status === 401 && shouldClearSession?.()) {
          await onUnauthorized?.();
        }
        throw error;
      }
      onBaseAccepted?.(base);
      if (response.status === 204) return null as T;
      return (await response.json()) as T;
    } catch (error) {
      // Auth/validation errors must surface; only rotate hosts on transport failures.
      if (error instanceof Error && 'status' in error) throw error;
      lastError = error;
      if (!isTransportFailure(error)) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}
