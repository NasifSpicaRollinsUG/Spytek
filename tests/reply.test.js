import test from 'node:test';
import assert from 'node:assert/strict';
import { withResearchProgress } from '../src/reply.js';

test('research progress never sends report messages and preserves the operation', async () => {
  const calls = [];
  const sock = { async sendMessage(jid, content) { calls.push({ jid, content }); } };
  const result = await withResearchProgress(sock, '120@g.us', async (report) => {
    await report({ stage: 'understanding' });
    await report({ stage: 'searching' });
    await report({ stage: 'evaluating_sources' });
    return 'answer';
  });
  assert.equal(result, 'answer');
  assert.equal(calls.length, 0);
});

test('voice-mode research stays silent while the operation continues', async () => {
  const calls = [];
  const sock = { async sendMessage(jid, content) { calls.push({ jid, content }); } };
  const result = await withResearchProgress(sock, 'chat@s.whatsapp.net', async (report) => {
    await report({ stage: 'understanding' });
    await report({ stage: 'searching' });
    return 'voice answer';
  }, { enabled: false });
  assert.equal(result, 'voice answer');
  assert.equal(calls.length, 0);
});

test('normal conversations do not create a progress message', async () => {
  const calls = [];
  const sock = { async sendMessage(jid, content) { calls.push(content); } };
  const result = await withResearchProgress(sock, 'chat@s.whatsapp.net', async () => 'ordinary reply');
  assert.equal(result, 'ordinary reply');
  assert.equal(calls.length, 0);
});

test('research progress callbacks remain harmless and never send status text', async () => {
  const calls = [];
  const sock = { async sendMessage(jid, content) { calls.push(content); } };
  const result = await withResearchProgress(sock, 'chat@s.whatsapp.net', async (report) => {
    await report({ stage: 'searching' });
    return 'still answered';
  });
  assert.equal(result, 'still answered');
  assert.equal(calls.length, 0);
});


import { sendReplyByMode, withReplyMode } from '../src/reply.js';

test('voice-mode requests are delivered as one audio reply', async () => {
  const sent = [];
  const presence = [];
  const sock = {
    async sendMessage(jid, content) { sent.push({ jid, content }); },
    async sendPresenceUpdate(state, jid) { presence.push({ state, jid }); }
  };
  const result = await sendReplyByMode(sock, 'chat@s.whatsapp.net', '  Hello there  ', 'voice', {
    voiceSender: async (target, jid, text) => target.sendMessage(jid, {
      audio: Buffer.from(text), mimetype: 'audio/ogg; codecs=opus', ptt: true
    })
  });
  assert.equal(result, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].content.audio.toString(), 'Hello there');
  assert.equal(sent[0].content.text, undefined);
  assert.deepEqual(presence, [
    { state: 'recording', jid: 'chat@s.whatsapp.net' },
    { state: 'paused', jid: 'chat@s.whatsapp.net' }
  ]);
});

test('voice-mode compatibility adapter converts only the target chat text replies', async () => {
  const sent = [];
  const sock = { async sendMessage(jid, content) { sent.push({ jid, content }); } };
  const adapted = withReplyMode(sock, 'chat@s.whatsapp.net', 'voice', {
    voiceSender: async (target, jid, text) => target.sendMessage(jid, { audio: Buffer.from(text), ptt: true })
  });
  assert.notEqual(adapted, sock);
  await adapted.sendMessage('other@s.whatsapp.net', { text: 'Other chat' });
  await adapted.sendMessage('chat@s.whatsapp.net', { text: 'Spoken reply' });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], { jid: 'other@s.whatsapp.net', content: { text: 'Other chat' } });
  assert.equal(sent[1].content.audio.toString(), 'Spoken reply');
});

test('empty text-only replies are not sent', async () => {
  const sent = [];
  const sock = { async sendMessage(jid, content) { sent.push(content); } };
  assert.equal(await sendReplyByMode(sock, 'chat@s.whatsapp.net', '   ', 'voice'), false);
  assert.equal(sent.length, 0);
});
