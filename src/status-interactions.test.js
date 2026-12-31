import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuotedStatusMessage, buildStatusAuthorScope, buildStatusPrompt, hasSupportedStatusContent, isValidStatusReaction, MAX_STATUS_MEDIA_BYTES, parseStatusInteractionDecision } from './status-interactions.js';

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

test('builds a quoted original personal Status and restores stored thumbnail buffers', () => {
  const record = {
    kind: 'personal',
    quotedMessage: {
      key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net', id: 'status-quote-1' },
      message: { imageMessage: { caption: 'At the lake', jpegThumbnail: { type: 'Buffer', data: [1, 2, 3] } } }
    }
  };
  const quoted = buildQuotedStatusMessage(record);
  assert.equal(quoted.key.remoteJid, 'status@broadcast');
  assert.equal(quoted.key.participant, '123@s.whatsapp.net');
  assert.equal(quoted.message.imageMessage.caption, 'At the lake');
  assert.deepEqual([...quoted.message.imageMessage.jpegThumbnail], [1, 2, 3]);
});

test('does not create a quoted reply for group statuses or missing quote context', () => {
  assert.equal(buildQuotedStatusMessage({ kind: 'group', quotedMessage: { key: { id: 'x' }, message: { conversation: 'x' } } }), null);
  assert.equal(buildQuotedStatusMessage({ kind: 'personal', quotedMessage: null }), null);
});

test('personal Status AI decision may include a reply and no author cooldown is applied by policy', () => {
  const decision = parseStatusInteractionDecision(JSON.stringify({
    action: 'both', reaction: '❤️', reply: 'That looks lovely!'
  }), { kind: 'personal', hasContent: true });
  assert.deepEqual(decision, { action: 'both', reaction: '❤️', reply: 'That looks lovely!' });
});


test('personal Status prompt encourages genuine curiosity and a conversation-starting question', () => {
  const prompt = buildStatusPrompt({ kind: 'personal', text: 'I finally started learning guitar!' }, false, 'Author likes music.');
  assert.match(prompt, /genuinely curious about a new Status/);
  assert.match(prompt, /one specific, open-ended question/);
  assert.match(prompt, /do not manufacture curiosity about unseen media/);
  assert.match(prompt, /no safe natural opening/);
});

test('group Status prompt remains reaction-only', () => {
  const prompt = buildStatusPrompt({ kind: 'group', text: 'Hello group' }, false, '');
  assert.match(prompt, /For a group Status, react only/);
  assert.match(prompt, /For group Status, only an emoji reaction is permitted/);
});
