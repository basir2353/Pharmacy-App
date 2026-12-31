import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  fetchWithTimeout,
  orderApiCandidates,
  requestWithFailover,
} from './apiTransport';

describe('orderApiCandidates', () => {
  it('prioritizes a configured last-known-good base without changing the rest', () => {
    const ordered = orderApiCandidates(
      [
        'http://127.0.0.1:4000',
        'http://10.0.2.2:4000',
        'http://192.168.1.20:4000',
        'https://hera-api-production-fd853786.up.railway.app',
      ],
      'http://10.0.2.2:4000',
    );
    assert.deepEqual(ordered, [
      'http://10.0.2.2:4000',
      'http://127.0.0.1:4000',
      'http://192.168.1.20:4000',
      'https://hera-api-production-fd853786.up.railway.app',
    ]);
  });

  it('ignores a stale last-known-good host that is not a configured candidate', () => {
    const candidates = ['http://127.0.0.1:4000', 'https://prod.example'];
    assert.deepEqual(orderApiCandidates(candidates, 'http://192.168.1.99:4000'), candidates);
  });

  it('normalizes trailing slashes and removes duplicate candidates', () => {
    assert.deepEqual(
      orderApiCandidates(
        ['http://127.0.0.1:4000/', 'http://127.0.0.1:4000', 'https://prod.example/'],
        'https://prod.example',
      ),
      ['https://prod.example', 'http://127.0.0.1:4000'],
    );
  });
});

describe('fetchWithTimeout', () => {
  it('aborts the underlying fetch signal when the timeout elapses', async () => {
    let signal: AbortSignal | undefined;
    let abortEvents = 0;
    const fetchFn = (_input: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          abortEvents += 1;
          reject(new Error('aborted'));
        });
      });
    };

    await assert.rejects(
      fetchWithTimeout('http://127.0.0.1:4000', '/slow', {}, new Headers(), 20, fetchFn),
      /API timeout \(http:\/\/127\.0\.0\.1:4000\/slow\)/,
    );
    assert.equal(signal?.aborted, true);
    assert.equal(abortEvents, 1);
  });

  it('clears its timeout timer after the fetch resolves', async () => {
    const originalClearTimeout = globalThis.clearTimeout;
    let cleared = 0;
    globalThis.clearTimeout = ((handle: Parameters<typeof clearTimeout>[0]) => {
      cleared += 1;
      return originalClearTimeout(handle);
    }) as typeof clearTimeout;

    try {
      const response = await fetchWithTimeout(
        'http://127.0.0.1:4000',
        '/ok',
        {},
        new Headers(),
        5000,
        async () => new Response('{"ok":true}', { status: 200 }),
      );
      assert.equal(response.status, 200);
    } finally {
      globalThis.clearTimeout = originalClearTimeout;
    }
    assert.equal(cleared, 1);
  });
});

describe('requestWithFailover', () => {
  it('tries candidates sequentially, aborts local timeouts, and remembers the working base', async () => {
    const calls: string[] = [];
    const accepted: string[] = [];
    const signals = new Map<string, AbortSignal | undefined>();
    let active = 0;
    let maxActive = 0;

    const fetchFn = async (input: string, init?: RequestInit) => {
      calls.push(input);
      signals.set(input, init?.signal ?? undefined);
      active += 1;
      maxActive = Math.max(maxActive, active);
      try {
        if (input === 'http://127.0.0.1:4000/data') {
          throw new TypeError('Network request failed');
        }
        if (input === 'http://10.0.2.2:4000/data') {
          await new Promise<void>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          });
        }
        return new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      } finally {
        active -= 1;
      }
    };

    const result = await requestWithFailover<{ ok: boolean }>({
      bases: [
        'http://127.0.0.1:4000',
        'http://10.0.2.2:4000',
        'https://hera-api-production-fd853786.up.railway.app',
      ],
      path: '/data',
      init: { method: 'POST', body: '{}' },
      headers: new Headers(),
      timeoutMs: 5000,
      fetchFn,
      timeoutForBase: (base, requested) =>
        base.startsWith('https://') ? requested : 15,
      onBaseAccepted: (base) => accepted.push(base),
    });

    assert.deepEqual(result, { ok: true });
    assert.deepEqual(calls, [
      'http://127.0.0.1:4000/data',
      'http://10.0.2.2:4000/data',
      'https://hera-api-production-fd853786.up.railway.app/data',
    ]);
    assert.equal(maxActive, 1);
    assert.equal(signals.get('http://10.0.2.2:4000/data')?.aborted, true);
    assert.deepEqual(accepted, ['https://hera-api-production-fd853786.up.railway.app']);
  });

  it('rotates away from an HTML 404 and records only the responding API base', async () => {
    const calls: string[] = [];
    const accepted: string[] = [];
    const fetchFn = async (input: string) => {
      calls.push(input);
      if (input.startsWith('https://stale.example')) {
        return new Response('<html>not found</html>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const result = await requestWithFailover<{ ok: boolean }>({
      bases: ['https://stale.example', 'http://localhost:4000'],
      path: '/data',
      init: {},
      headers: new Headers(),
      timeoutMs: 1000,
      fetchFn,
      onBaseAccepted: (base) => accepted.push(base),
    });

    assert.deepEqual(result, { ok: true });
    assert.deepEqual(calls, ['https://stale.example/data', 'http://localhost:4000/data']);
    assert.deepEqual(accepted, ['http://localhost:4000']);
  });

  it('clears the session on a current-token 401 and does not rotate hosts', async () => {
    const calls: string[] = [];
    const accepted: string[] = [];
    let unauthorized = 0;
    const fetchFn = async (input: string) => {
      calls.push(input);
      return new Response(
        JSON.stringify({ message: 'Session expired', code: 'SESSION_EXPIRED' }),
        {
          status: 401,
          headers: { 'content-type': 'application/json' },
        },
      );
    };

    await assert.rejects(
      requestWithFailover({
        bases: ['http://127.0.0.1:4000', 'https://prod.example'],
        path: '/auth/me',
        init: {},
        headers: new Headers({ Authorization: 'Bearer current' }),
        timeoutMs: 1000,
        fetchFn,
        onBaseAccepted: (base) => accepted.push(base),
        shouldClearSession: () => true,
        onUnauthorized: () => {
          unauthorized += 1;
        },
      }),
      (error: unknown) => {
        const apiError = error as Error & { status?: number; code?: string };
        assert.equal(apiError.message, 'Session expired');
        assert.equal(apiError.status, 401);
        assert.equal(apiError.code, 'SESSION_EXPIRED');
        return true;
      },
    );

    assert.deepEqual(calls, ['http://127.0.0.1:4000/auth/me']);
    assert.deepEqual(accepted, ['http://127.0.0.1:4000']);
    assert.equal(unauthorized, 1);
  });

  it('does not clear a newer session when a stale request gets 401', async () => {
    let unauthorized = 0;
    const fetchFn = async () =>
      new Response('{"message":"Session expired"}', {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });

    await assert.rejects(
      requestWithFailover({
        bases: ['http://127.0.0.1:4000'],
        path: '/auth/me',
        init: {},
        headers: new Headers(),
        timeoutMs: 1000,
        fetchFn,
        shouldClearSession: () => false,
        onUnauthorized: () => {
          unauthorized += 1;
        },
      }),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 401);
        return true;
      },
    );

    assert.equal(unauthorized, 0);
  });
});
