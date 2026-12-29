import test from 'node:test';
import assert from 'node:assert/strict';
import { runInChatQueue } from '../src/chat-processing-queue.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('a slow owner test chat does not block the girlfriend chat', async () => {
  const testGate = deferred();
  const events = [];
  const testTask = runInChatQueue('owner-test-chat', async () => {
    events.push('test-start');
    await testGate.promise;
    events.push('test-end');
  });
  const girlfriendTask = runInChatQueue('girlfriend-live-chat', async () => {
    events.push('girlfriend-reply');
  });

  await girlfriendTask;
  assert.deepEqual(events, ['test-start', 'girlfriend-reply']);
  testGate.resolve();
  await testTask;
  assert.deepEqual(events, ['test-start', 'girlfriend-reply', 'test-end']);
});

test('messages in the same chat remain FIFO ordered', async () => {
  const gate = deferred();
  const started = deferred();
  const events = [];
  const first = runInChatQueue('same-chat', async () => {
    events.push('first-start');
    started.resolve();
    await gate.promise;
    events.push('first-end');
  });
  const second = runInChatQueue('same-chat', async () => {
    events.push('second');
  });

  await started.promise;
  assert.deepEqual(events, ['first-start']);
  gate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first-start', 'first-end', 'second']);
});

test('a failed task does not poison later work in the same chat', async () => {
  await assert.rejects(runInChatQueue('recovering-chat', async () => {
    throw new Error('expected failure');
  }), /expected failure/);
  const result = await runInChatQueue('recovering-chat', async () => 'recovered');
  assert.equal(result, 'recovered');
});
