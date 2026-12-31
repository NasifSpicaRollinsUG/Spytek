import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSupportedStatusContent, isValidStatusReaction, MAX_STATUS_MEDIA_BYTES, parseStatusInteractionDecision } from './status-interactions.js';

test('accepts a single emoji reaction and rejects text or multiple emoji', () => {
  assert.equal(isValidStatusReaction('❤️'), true);
  assert.equal(isValidStatusReaction('😂'), true);
  assert.equal(isValidStatusReaction('hello'), false);
  assert.equal(isValidStatusReaction('❤️😂'), false);
});

test('parses a valid private reaction and reply decision', () => {
  assert.deepEqual(
    parseStatusInteractionDecision('{"action":"both","reaction":"❤️","reply":"That is a lovely view."}'),
    { action: 'both', reaction: '❤️', reply: 'That is a lovely view.' }
  );
});

test('never permits private replies to group Status updates', () => {
  assert.deepEqual(
    parseStatusInteractionDecision('{"action":"both","reaction":"🔥","reply":"Nice!"}', { kind: 'group' }),
    { action: 'react', reaction: '🔥' }
  );
});

test('does not act on media without a supplied caption or text', () => {
  assert.deepEqual(
    parseStatusInteractionDecision('{"action":"react","reaction":"❤️"}', { hasText: false }),
    { action: 'none' }
  );
});

test('a private reply alone cannot satisfy the mandatory reaction requirement', () => {\n  assert.deepEqual(parseStatusInteractionDecision('{"action":"reply","reply":"Hello"}'), { action: 'none' });\n});\n\ntest('rejects malformed or unsupported model output safely', () => {
  assert.deepEqual(parseStatusInteractionDecision('not json'), { action: 'none' });
  assert.deepEqual(parseStatusInteractionDecision('{"action":"reply","reply":"Hello"}', { hasContent: true }), { action: 'none' });
  assert.deepEqual(parseStatusInteractionDecision('{"action":"react","reaction":"not an emoji"}'), { action: 'none' });
});
