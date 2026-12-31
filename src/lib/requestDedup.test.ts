import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createSharedRequestRunner } from './requestDedup';

describe('createSharedRequestRunner', () => {
  it('shares one in-flight task per key and clears it after resolving', async () => {
    const runner = createSharedRequestRunner();
    let calls = 0;
    let resolveTask: ((value: string) => void) | undefined;
    const task = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        resolveTask = resolve;
      });
    };

    const first = runner.run('unread', task);
    const second = runner.run('unread', task);
    assert.equal(runner.isInFlight('unread'), true);
    assert.equal(runner.inFlightCount, 1);

    await Promise.resolve();
    assert.equal(calls, 1);
    resolveTask?.('3');

    const [a, b] = await Promise.all([first, second]);
    assert.deepEqual(a, { value: '3', executed: true });
    assert.deepEqual(b, { value: '3', executed: true });
    assert.equal(calls, 1);
    assert.equal(runner.isInFlight('unread'), false);
  });

  it('skips a fresh completed request and returns its cached value', async () => {
    let now = 10_000;
    const runner = createSharedRequestRunner(() => now);
    let calls = 0;
    const task = async () => {
      calls += 1;
      return { code: 'PKR' };
    };

    const first = await runner.run('currency', task, { maxAgeMs: 60_000 });
    assert.deepEqual(first, { value: { code: 'PKR' }, executed: true });
    assert.equal(calls, 1);

    now = 40_000;
    const second = await runner.run('currency', task, { maxAgeMs: 60_000 });
    assert.deepEqual(second, { value: { code: 'PKR' }, executed: false });
    assert.equal(calls, 1);

    now = 70_001;
    const third = await runner.run('currency', task, { maxAgeMs: 60_000 });
    assert.deepEqual(third, { value: { code: 'PKR' }, executed: true });
    assert.equal(calls, 2);
  });

  it('force bypasses freshness but still joins an in-flight request', async () => {
    const runner = createSharedRequestRunner();
    let calls = 0;
    const task = async () => {
      calls += 1;
      return calls;
    };

    await runner.run('catalog', task, { maxAgeMs: 5_000 });
    const cached = await runner.run('catalog', task, { maxAgeMs: 5_000, force: true });
    assert.deepEqual(cached, { value: 2, executed: true });
    assert.equal(calls, 2);

    const forced = await runner.run('catalog', task, { maxAgeMs: 5_000, force: true });
    assert.deepEqual(forced, { value: 3, executed: true });
    assert.equal(calls, 3);
  });

  it('does not cache failures so a later call can retry', async () => {
    const runner = createSharedRequestRunner();
    let calls = 0;
    const task = async () => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      return 'ok';
    };

    await assert.rejects(runner.run('currency', task, { maxAgeMs: 60_000 }), /offline/);
    assert.equal(runner.isInFlight('currency'), false);

    const retry = await runner.run('currency', task, { maxAgeMs: 60_000 });
    assert.deepEqual(retry, { value: 'ok', executed: true });
    assert.equal(calls, 2);
  });

  it('supports seeding freshness from a bootstrap load and clearing it', async () => {
    let now = 1_000;
    const runner = createSharedRequestRunner(() => now);
    let calls = 0;
    const task = async () => {
      calls += 1;
      return 'fresh';
    };

    runner.markCompleted('unread', undefined, now);
    const skipped = await runner.run('unread', task, { maxAgeMs: 3_000 });
    assert.equal(skipped.executed, false);
    assert.equal(calls, 0);

    now = 4_000;
    const ran = await runner.run('unread', task, { maxAgeMs: 3_000 });
    assert.deepEqual(ran, { value: 'fresh', executed: true });
    assert.equal(calls, 1);

    runner.clearCompleted();
    now = 4_500;
    const afterClear = await runner.run('unread', task, { maxAgeMs: 3_000 });
    assert.equal(afterClear.executed, true);
    assert.equal(calls, 2);
  });

  it('tracks keys independently', async () => {
    const runner = createSharedRequestRunner();
    const [a, b] = await Promise.all([
      runner.run('a', async () => 1, { maxAgeMs: 1_000 }),
      runner.run('b', async () => 2, { maxAgeMs: 1_000 }),
    ]);
    assert.equal(a.value, 1);
    assert.equal(b.value, 2);
    assert.deepEqual(runner.getFresh('a', 1_000), { value: 1 });
    assert.equal(runner.getFresh('a', 0), undefined);
    assert.equal(runner.getFresh('missing', 1_000), undefined);
  });
});
