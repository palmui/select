import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelectData } from '../dist/index.js';

const turn = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
};

test('data snapshots own their source arrays and retain immutable containers across resets', () => {
  const firstRow = { id: 1, label: 'One' };
  const secondRow = { id: 2, label: 'Two' };
  const source = [firstRow, secondRow];
  const data = createSelectData(row => row.id);

  try {
    data.reset({ active: false, items: source });
    const first = data.getSnapshot();
    assert.equal(data.getSnapshot(), first);

    source.splice(0, source.length, { id: 3, label: 'External replacement' });
    assert.deepEqual(first.items, [firstRow, secondRow]);
    assert.equal(data.getSnapshot(), first);

    // Test only the snapshot and array containers; generic row objects remain opaque.
    Reflect.set(first, 'isLoading', true);
    Reflect.set(first, 'items', []);
    Reflect.set(first.items, 0, { id: 4, label: 'Consumer replacement' });
    Reflect.set(first.items, 'length', 0);
    assert.equal(first.isLoading, false);
    assert.deepEqual(first.items, [firstRow, secondRow]);
    assert.equal(data.getSnapshot(), first);

    data.reset({ active: false, items: [{ id: 5, label: 'Next source' }] });
    const second = data.getSnapshot();
    assert.notEqual(second, first);
    assert.equal(data.getSnapshot(), second);
    assert.deepEqual(second.items, [{ id: 5, label: 'Next source' }]);
    assert.deepEqual(first.items, [firstRow, secondRow]);
    assert.equal(first.isLoading, false);
  } finally {
    data.destroy();
  }
});

for (const outcome of ['success', 'rejection']) {
  test(`destroy settles pending pagination and ignores its late ${outcome}`, { timeout: 5000 }, async () => {
    const provider = deferred();
    const data = createSelectData(row => row.id);
    let signal, attempts = 0, staleCursorCalls = 0, notifications = 0;
    data.subscribe(() => notifications++);

    try {
      data.reset({
        active: true,
        loader: async () => ({
          data: [{ id: 1 }],
          next: context => {
            attempts++;
            signal = context.signal;
            return provider.promise;
          },
        }),
      });
      await turn();
      const completion = data.loadMore();
      assert.equal(attempts, 1);
      assert.equal(signal.aborted, false);
      assert.equal(data.getSnapshot().isLoadingMore, true);

      data.destroy();
      const terminal = data.getSnapshot();
      const terminalNotifications = notifications;
      assert.equal(signal.aborted, true);
      // The provider stays unresolved until after the public operation settles.
      await completion;
      assert.deepEqual(terminal.items, [{ id: 1 }]);
      assert.equal(terminal.isLoading, false);
      assert.equal(terminal.isLoadingMore, false);
      assert.equal(terminal.error, null);
      assert.equal(terminal.hasMore, false);

      if (outcome === 'success') {
        provider.resolve({
          data: [{ id: 2 }],
          next: async () => { staleCursorCalls++; return { data: [{ id: 3 }] }; },
        });
      } else {
        provider.reject(new Error('obsolete page failure'));
      }
      await turn();
      await data.loadMore();
      await data.retry();
      assert.equal(data.getSnapshot(), terminal);
      assert.equal(notifications, terminalNotifications);
      assert.equal(attempts, 1);
      assert.equal(staleCursorCalls, 0);
    } finally {
      data.destroy();
      provider.resolve({ data: [] });
    }
  });
}
