import test from 'node:test';
import assert from 'node:assert/strict';
import { createDebouncedTask } from '../src/lib/use-debounced-value';

test('Search debounce cancels a burst and runs only the final query', async () => {
  const committed: string[] = [];
  let latest = '';
  const task = createDebouncedTask(() => committed.push(latest), 350);

  for (const value of 'products1') {
    latest = value;
    task.schedule();
  }

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(committed, []);

  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(committed, ['1']);
  task.cancel();
});

test('Search debounce cancellation prevents an unmounted task from committing', async () => {
  let calls = 0;
  const task = createDebouncedTask(() => calls++, 350);
  task.schedule();
  task.cancel();

  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(calls, 0);
});
