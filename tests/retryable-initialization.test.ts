import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRetryableInitializer } from '../src/server/retryable-initialization.ts';

test('concurrent initialization calls share one in-flight attempt', async () => {
  let calls = 0;
  let resolveAttempt!: () => void;
  const initialize = createRetryableInitializer(() => {
    calls += 1;
    return new Promise<void>((resolve) => { resolveAttempt = resolve; });
  });

  const first = initialize();
  const second = initialize();
  assert.equal(calls, 0);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolveAttempt();
  await Promise.all([first, second]);
  assert.equal(initialize(), first);
});

test('a failed initialization can be retried by a later request', async () => {
  let calls = 0;
  const initialize = createRetryableInitializer(async () => {
    calls += 1;
    if (calls === 1) throw new Error('temporary database startup failure');
  });

  await assert.rejects(initialize(), /temporary database startup failure/);
  await initialize();
  assert.equal(calls, 2);
  assert.equal(initialize(), initialize());
});
