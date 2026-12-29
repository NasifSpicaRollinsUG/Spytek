import test from 'node:test';
import assert from 'node:assert/strict';
import { sendReplyByMode, withReplyMode, resolveReplyMode, sanitizeVoiceReplyText } from '../src/reply.js';
import { parseVoiceInfoCommand } from '../src/owner-commands.js';

test('typed messages receive text only', async () => {
  const events = [];
  const sock = { async sendMessage(jid, payload) { events.push({ jid, payload }); } };
  await sendReplyByMode(sock, 'chat@s.whatsapp.net', 'Hello there', 'text');
  assert.deepEqual(events, [{ jid: 'chat@s.whatsapp.net', payload: { text: 'Hello there' } }]);
});

test('voice mode sends exactly one WhatsApp audio message', async () => {
  const events = [];
  const sock = { async sendMessage(jid, payload) { events.push({ jid, payload }); } };
  const sent = await sendReplyByMode(sock, 'chat@s.whatsapp.net', 'Hello there', 'voice', {
    voiceSender: async (target, jid, text) => target.sendMessage(jid, {
      audio: Buffer.from(text), mimetype: 'audio/ogg; codecs=opus', ptt: true
    })
  });
  assert.equal(sent, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.audio.toString(), 'Hello there');
  assert.equal(events[0].payload.text, undefined);
});

test('Mine can explicitly retain text-only delivery even for audio input', async () => {
  const events = [];
  const sock = { async sendMessage(jid, payload) { events.push({ jid, payload }); } };
  await sendReplyByMode(sock, 'chat@s.whatsapp.net', 'Hello there', 'text');
  assert.deepEqual(events, [{ jid: 'chat@s.whatsapp.net', payload: { text: 'Hello there' } }]);
});

test('voice-mode proxy converts owner command text into one voice note', async () => {
  const events = [];
  const sock = {
    user: { id: 'bot@s.whatsapp.net' },
    async sendMessage(jid, payload) { events.push({ jid, payload }); },
    async groupFetchAllParticipating() { return {}; }
  };
  const proxy = withReplyMode(sock, 'owner@s.whatsapp.net', 'voice', {
    voiceSender: async (target, jid, text) => target.sendMessage(jid, {
      audio: Buffer.from(text), mimetype: 'audio/ogg; codecs=opus', ptt: true
    })
  });
  assert.equal(await proxy.groupFetchAllParticipating().then(x => Object.keys(x).length), 0);
  await proxy.sendMessage('owner@s.whatsapp.net', { text: 'status' });
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.audio.toString(), 'status');
  assert.equal(events[0].payload.text, undefined);
});

test('empty replies are not sent in text-only mode', async () => {
  const events = [];
  const sock = { async sendMessage(jid, payload) { events.push({ jid, payload }); } };
  assert.equal(await sendReplyByMode(sock, 'chat@s.whatsapp.net', '   ', 'voice'), false);
  assert.equal(events.length, 0);
});

test('voice information commands remain recognised', () => {
  assert.equal(parseVoiceInfoCommand('show me the status'), 'status');
  assert.equal(parseVoiceInfoCommand('list groups'), 'groups');
  assert.equal(parseVoiceInfoCommand('what are the rules for DIE HARDS'), 'group DIE HARDS rules');
  assert.equal(parseVoiceInfoCommand('reset group DIE HARDS confirm'), null);
});

test('explicit voice requests override typed-message text default', () => {
  assert.equal(resolveReplyMode({ voiceRequested: true, incomingMediaKind: null }), 'voice');
  assert.equal(resolveReplyMode({ voiceRequested: false, incomingMediaKind: 'audio' }), 'voice');
  assert.equal(resolveReplyMode({ voiceRequested: false, incomingMediaKind: null }), 'text');
});


test('spoken replies remove false text-only and cannot-speak claims', () => {
  assert.equal(sanitizeVoiceReplyText("I wish I could, but I'm text-based—no voice feature just yet."), 'Hey! 😊');
  assert.equal(sanitizeVoiceReplyText("I'm text-based. Hey there, how are you?"), 'Hey there, how are you?');
  assert.equal(sanitizeVoiceReplyText("I can't send voice notes. Let me greet you."), 'Let me greet you.');
});

test('spoken reply safeguard does not alter ordinary text replies', async () => {
  const events = [];
  const sock = { async sendMessage(jid, payload) { events.push({ jid, payload }); } };
  await sendReplyByMode(sock, 'chat@s.whatsapp.net', "I'm text-based.", 'text');
  assert.equal(events[0].payload.text, "I'm text-based.");
});


test('voice delivery sanitizes a false text-only claim before speech synthesis', async () => {
  const spoken = [];
  const sock = { async sendMessage() {} };
  await sendReplyByMode(sock, 'chat@s.whatsapp.net', "I'm text-based. Hey there!", 'voice', {
    voiceSender: async (_target, _jid, text) => spoken.push(text)
  });
  assert.deepEqual(spoken, ['Hey there!']);
});
