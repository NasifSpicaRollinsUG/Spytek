import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGroupWelcome, queueGroupWelcome } from '../src/group-welcome.js';

test('formats a contextual welcome with mentions and avoids duplicate members', () => {
  const payload = formatGroupWelcome([
    { jid: '256700000001@s.whatsapp.net', name: 'Amina' },
    { jid: '256700000001@s.whatsapp.net', name: 'Amina' },
    { jid: '256700000002@s.whatsapp.net', name: 'Sam' }
  ], 'Amina @256700000001 and Sam @256700000002, glad you made it into the chat!');
  assert.equal(payload.mentions.length, 2);
  assert.match(payload.text, /glad you made it/);
  assert.match(payload.text, /@256700000001/);
  assert.match(payload.text, /@256700000002/);
});

test('does not send a canned welcome when contextual generation is unavailable', async () => {
  assert.equal(formatGroupWelcome([{ jid: '256700000001@s.whatsapp.net', name: 'Amina' }], null), null);
});

test('batches simultaneous join events and generates one history-aware welcome', async () => {
  const sent = [];
  const generated = [];
  const sock = { sendMessage: async (jid, payload) => sent.push({ jid, payload }) };
  const generateWelcome = async (groupId, members) => {
    generated.push({ groupId, members });
    return 'Amina and Sam, good timing — we were just discussing the project. @256700000001 @256700000002';
  };
  queueGroupWelcome(sock, 'group@g.us', [{ jid: '256700000001@s.whatsapp.net', name: 'Amina' }], 5, generateWelcome);
  queueGroupWelcome(sock, 'group@g.us', [{ jid: '256700000002@s.whatsapp.net', name: 'Sam' }], 5, generateWelcome);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.mentions.length, 2);
  assert.equal(generated.length, 1);
  assert.equal(generated[0].groupId, 'group@g.us');
  assert.equal(generated[0].members.length, 2);
});

test('keeps generated welcomes brief', () => {
  const payload = formatGroupWelcome(
    [{ jid: '256700000001@s.whatsapp.net', name: 'Amina' }],
    '@256700000001 ' + 'A'.repeat(500)
  );
  assert.equal(payload.text.length, 320);
});
