import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPrivateProcessingErrorNoticesForTests,
  shouldSendPrivateProcessingErrorNotice
} from './private-error-notice.js';

test('private processing notices are throttled independently per chat', () => {
  clearPrivateProcessingErrorNoticesForTests();
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-a', { now: 1000 }), true);
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-a', { now: 2000 }), false);
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-b', { now: 2000 }), true);
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-a', { now: 301000 }), true);
});

test('invalid chat identifiers never create notice slots', () => {
  clearPrivateProcessingErrorNoticesForTests();
  assert.equal(shouldSendPrivateProcessingErrorNotice('', { now: 1000 }), false);
  assert.equal(shouldSendPrivateProcessingErrorNotice(null, { now: 1000 }), false);
});

test('zero cooldown permits immediate subsequent notices', () => {
  clearPrivateProcessingErrorNoticesForTests();
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-a', { now: 1000, cooldownMs: 0 }), true);
  assert.equal(shouldSendPrivateProcessingErrorNotice('chat-a', { now: 1000, cooldownMs: 0 }), true);
});
