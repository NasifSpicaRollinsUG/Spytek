import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAppreciationMessage,
  appreciationFingerprint,
  isAppreciationTooSimilar,
  sendMineAppreciationOnce,
  MINE_APPRECIATION_SLOTS,
  isMineAppreciationDue
} from '../src/mine-appreciation.js';

test('appreciation normalization ignores emoji and punctuation changes', () => {
  assert.equal(normalizeAppreciationMessage('You matter to me 🥰❤️!'), normalizeAppreciationMessage('YOU matter to me.'));
  assert.equal(appreciationFingerprint('You matter to me 🥰❤️!'), appreciationFingerprint('YOU matter to me.'));
});

test('a previously used message and a trivial rewrite are rejected', () => {
  const sent = 'I wanted to pause for a moment and appreciate you. Your presence can bring warmth to an ordinary day.';
  assert.equal(isAppreciationTooSimilar(sent, [{ text: sent }]), true);
  assert.equal(isAppreciationTooSimilar(sent + ' ❤️', [{ text: sent }]), true);
});

test('delivery refuses to send when no model reasoning function is available', async () => {
  let sends = 0;
  const result = await sendMineAppreciationOnce({ sendMessage: async () => { sends += 1; } }, 'recipient@s.whatsapp.net', {
    getHistory: async () => []
  });
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'reasoning_unavailable');
  assert.equal(sends, 0);
});

test('delivery claims a model-generated message before sending and marks success once', async () => {
  const calls = [];
  const result = await sendMineAppreciationOnce(
    { sendMessage: async (jid, payload) => calls.push({ jid, payload }) },
    'recipient@s.whatsapp.net',
    {
      getHistory: async () => [],
      generateMessage: async () => 'I remembered your project goal. How is it coming along?',
      claim: async (text) => ({ claimed: true, entry: { id: 'claim-1', text } }),
      markDelivered: async (id) => calls.push({ delivered: id }),
      recordEvent: async () => {}
    }
  );
  assert.equal(result.sent, true);
  assert.equal(calls[0].jid, 'recipient@s.whatsapp.net');
  assert.equal(calls[0].payload.text, 'I remembered your project goal. How is it coming along?');
  assert.deepEqual(calls[1], { delivered: 'claim-1' });
});

test('empty and repetitive model output is skipped without sending', async () => {
  let sends = 0;
  const result = await sendMineAppreciationOnce({ sendMessage: async () => { sends += 1; } }, 'recipient@s.whatsapp.net', {
    getHistory: async () => [{ text: 'I hope today treats you gently.' }],
    generateMessage: async () => 'I hope today treats you gently.',
    claim: async () => ({ claimed: true, entry: { id: 'claim-2' } }),
    markDelivered: async () => {},
    recordEvent: async () => {}
  });
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'too_similar');
  assert.equal(sends, 0);
});

test('an uncertain WhatsApp send is never retried with the same claimed message', async () => {
  let claimed = false;
  let sends = 0;
  const dependencies = {
    getHistory: async () => [],
    generateMessage: async () => 'I remembered your project goal. How is it coming along?',
    claim: async (text) => {
      if (claimed) return { claimed: false, reason: 'duplicate_or_similar' };
      claimed = true;
      return { claimed: true, entry: { id: 'claim-3', text } };
    },
    markDelivered: async () => true,
    recordEvent: async () => {}
  };
  const sock = { sendMessage: async () => { sends += 1; throw new Error('connection lost'); } };
  const first = await sendMineAppreciationOnce(sock, 'recipient@s.whatsapp.net', dependencies);
  const second = await sendMineAppreciationOnce(sock, 'recipient@s.whatsapp.net', dependencies);
  assert.equal(first.reason, 'delivery_uncertain');
  assert.equal(second.sent, false);
  assert.equal(sends, 1);
});

test('caring note delivery still has four separate daily Kampala scheduling windows', () => {
  assert.deepEqual(MINE_APPRECIATION_SLOTS.map((slot) => slot.id), ['morning', 'after_lunch', 'night', 'later_night']);
  const activatedAt = '2026-12-01T00:00:00+03:00';
  const quietActivity = '2026-12-13T00:00:00+03:00';
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T08:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T11:00:00+03:00'), history: [] }), false);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T14:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T20:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T22:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T08:55:00+03:00'), history: [{ slot: 'morning', status: 'delivered', deliveredAt: '2026-12-13T08:30:00+03:00' }] }), false);
});
