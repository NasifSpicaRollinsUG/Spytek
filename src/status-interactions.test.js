import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatusAuthorScope, hasSupportedStatusContent, isValidStatusReaction, MAX_STATUS_MEDIA_BYTES, parseStatusInteractionDecision } from './status-interactions.js';

test('accepts a single emoji reaction and rejects text or multiple emoji', () => {
  assert.equal(isValidStatusReaction('❤️'), true);
  assert.equal(isValidStatusReaction('😂'), true);
  assert.equal(isValidStatusReaction('hello'), false);
  assert.equal(isValidStatusReaction('❤️😂'), false);
});

test('parses a valid personal reaction and optional private reply', () => {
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

test('supports text, image, video, GIF, audio, document and sticker Statuses', () => {
  for (const mediaType of ['image', 'video', 'gif', 'audio', 'document', 'sticker']) {
    assert.equal(hasSupportedStatusContent({ mediaType }), true);
    assert.deepEqual(
      parseStatusInteractionDecision('{"action":"react","reaction":"❤️"}', { hasContent: true }),
      { action: 'react', reaction: '❤️' }
    );
  }
  assert.equal(hasSupportedStatusContent({ text: 'Hello', mediaType: 'text' }), true);
  assert.equal(hasSupportedStatusContent({ mediaType: 'text' }), false);
  assert.equal(MAX_STATUS_MEDIA_BYTES, 2 * 1024 * 1024);
});

test('a private reply alone cannot satisfy the mandatory reaction requirement', () => {
  assert.deepEqual(parseStatusInteractionDecision('{"action":"reply","reply":"Hello"}'), { action: 'none' });
});

test('rejects malformed or unsupported model output safely', () => {
  assert.deepEqual(parseStatusInteractionDecision('not json'), { action: 'none' });
  assert.deepEqual(parseStatusInteractionDecision('{"action":"react","reaction":"not an emoji"}'), { action: 'none' });
});


test('loads private Status author personalization only from that author private scope', () => {
  assert.equal(
    buildStatusAuthorScope({ kind: 'personal', authorId: '256700000001@s.whatsapp.net' }),
    'abbie:private:256700000001@s.whatsapp.net'
  );
});

test('loads group Status author personalization from the matching group-member scope', () => {
  assert.equal(
    buildStatusAuthorScope({
      kind: 'group',
      authorId: '256700000002@s.whatsapp.net',
      messageKey: { remoteJid: '120363000000000000@g.us' }
    }),
    'group:120363000000000000@g.us:256700000002@s.whatsapp.net'
  );
});

test('does not fall back to another scope when group identity is incomplete', () => {
  assert.equal(buildStatusAuthorScope({ kind: 'group', authorId: '256700000002@s.whatsapp.net' }), null);
  assert.equal(buildStatusAuthorScope({ kind: 'personal' }), null);
});
