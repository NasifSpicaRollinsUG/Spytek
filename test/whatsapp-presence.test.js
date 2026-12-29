import test from 'node:test';
import assert from 'node:assert/strict';
import { withComposingPresence, sendReplyByMode } from '../src/reply.js';

function fakeSocket() {
  const events = [];
  return {
    events,
    async sendPresenceUpdate(state, jid) { events.push(['presence', state, jid]); },
    async sendMessage(jid, payload) { events.push(['message', jid, payload]); }
  };
}

test('composing presence surrounds response generation and is cleared', async () => {
  const sock = fakeSocket();
  const result = await withComposingPresence(sock, 'chat@s.whatsapp.net', async () => {
    sock.events.push(['generate']);
    return 'answer';
  });
  assert.equal(result, 'answer');
  assert.deepEqual(sock.events, [
    ['presence', 'composing', 'chat@s.whatsapp.net'],
    ['generate'],
    ['presence', 'paused', 'chat@s.whatsapp.net']
  ]);
});

test('composing presence is cleared when generation throws', async () => {
  const sock = fakeSocket();
  await assert.rejects(
    withComposingPresence(sock, 'chat@s.whatsapp.net', async () => { throw new Error('test'); }),
    /test/
  );
  assert.deepEqual(sock.events.map((event) => event.slice(0, 2)), [
    ['presence', 'composing'],
    ['presence', 'paused']
  ]);
});

test('text replies clear presence after sending', async () => {
  const sock = fakeSocket();
  assert.equal(await sendReplyByMode(sock, 'chat@s.whatsapp.net', 'hello', 'text'), true);
  assert.deepEqual(sock.events.map((event) => event[0] === 'presence' ? event.slice(0, 2) : ['message']), [
    ['message'],
    ['presence', 'paused']
  ]);
});

test('voice-note replies publish recording presence and send audio only', async () => {
  const sock = fakeSocket();
  assert.equal(await sendReplyByMode(sock, 'chat@s.whatsapp.net', 'hello', 'voice', {
    voiceSender: async (target, jid, text) => target.sendMessage(jid, {
      audio: Buffer.from(text), mimetype: 'audio/ogg; codecs=opus', ptt: true
    })
  }), true);
  assert.deepEqual(sock.events, [
    ['presence', 'recording', 'chat@s.whatsapp.net'],
    ['message', 'chat@s.whatsapp.net', { audio: Buffer.from('hello'), mimetype: 'audio/ogg; codecs=opus', ptt: true }],
    ['presence', 'paused', 'chat@s.whatsapp.net']
  ]);
});

test('presence update failures do not block a reply', async () => {
  const sock = fakeSocket();
  sock.sendPresenceUpdate = async () => { throw new Error('presence unavailable'); };
  let generated = false;
  const result = await withComposingPresence(sock, 'chat@s.whatsapp.net', async () => {
    generated = true;
    return 'still works';
  }, { logger: { warn() {} } });
  assert.equal(generated, true);
  assert.equal(result, 'still works');
});
