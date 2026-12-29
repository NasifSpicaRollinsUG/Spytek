import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAppreciationMessage,
  appreciationFingerprint,
  isAppreciationTooSimilar,
  createAppreciationCandidate,
  sendMineAppreciationOnce,
  MINE_APPRECIATION_SLOTS,
  isMineAppreciationDue,
  classifyMineMood,
  getMineMoodForNow,
  extractMinePersonalizationTopics
} from '../src/mine-appreciation.js';

test('appreciation normalization ignores emoji and punctuation changes', () => {
  assert.equal(
    normalizeAppreciationMessage('You matter to me 🥰❤️!'),
    normalizeAppreciationMessage('YOU matter to me.')
  );
  assert.equal(
    appreciationFingerprint('You matter to me 🥰❤️!'),
    appreciationFingerprint('YOU matter to me.')
  );
});

test('a previously used message and a trivial rewrite are rejected', () => {
  const sent = 'I wanted to pause for a moment and appreciate you 🥰. Your presence can bring warmth to an ordinary day. I hope today gives some of that goodness back to you.';
  assert.equal(isAppreciationTooSimilar(sent, [{ text: sent }]), true);
  assert.equal(isAppreciationTooSimilar(sent.replace('🥰', '❤️'), [{ text: sent }]), true);
});

test('the code-based generator selects a fresh authored composition', () => {
  let cursor = 0;
  const generated = createAppreciationCandidate([], {
    random: (limit) => {
      const value = cursor % limit;
      cursor += 1;
      return value;
    }
  });
  assert.equal(typeof generated, 'string');
  assert.ok(generated.length > 40);
  assert.equal(isAppreciationTooSimilar(generated, []), false);
});

test('the generator stops rather than reusing a message when its candidate space is exhausted', () => {
  const sent = createAppreciationCandidate([], { random: () => 0 });
  assert.equal(typeof sent, 'string');
  const generated = createAppreciationCandidate([{ text: sent }], {
    maxAttempts: 128,
    random: () => 0
  });
  assert.equal(generated, null);
});

test('delivery claims before sending and marks a successful send once', async () => {
  const calls = [];
  const result = await sendMineAppreciationOnce(
    { sendMessage: async (jid, payload) => calls.push({ jid, payload }) },
    'recipient@s.whatsapp.net',
    {
      getHistory: async () => [],
      claim: async (text) => ({ claimed: true, entry: { id: 'claim-1', text } }),
      markDelivered: async (id) => calls.push({ delivered: id }),
      recordEvent: async () => {}
    }
  );
  assert.equal(result.sent, true);
  assert.equal(calls[0].jid, 'recipient@s.whatsapp.net');
  assert.equal(typeof calls[0].payload.text, 'string');
  assert.deepEqual(calls[1], { delivered: 'claim-1' });
});

test('an uncertain WhatsApp send is not retried by the delivery helper', async () => {
  let claimed = false;
  let sends = 0;
  const dependencies = {
    getHistory: async () => claimed ? [{ text: 'I wanted to pause for a moment and appreciate you. Your presence can bring warmth to an ordinary day. I hope today gives some of that goodness back to you.' }] : [],
    claim: async (text) => {
      if (claimed) return { claimed: false, reason: 'duplicate_or_similar' };
      claimed = true;
      return { claimed: true, entry: { id: 'claim-2', text } };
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


test('caring notes have four separate daily Kampala delivery windows', () => {
  assert.deepEqual(MINE_APPRECIATION_SLOTS.map((slot) => slot.id), ['morning', 'after_lunch', 'night', 'later_night']);
  const activatedAt = '2026-12-01T00:00:00+03:00';
  const quietActivity = '2026-12-13T00:00:00+03:00';
  const morning = new Date('2026-12-13T08:55:00+03:00');
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: morning, history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T11:00:00+03:00'), history: [] }), false);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T14:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T20:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T22:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt: quietActivity, now: new Date('2026-12-13T08:55:00+03:00'), history: [{ slot: 'morning', status: 'delivered', deliveredAt: '2026-12-13T08:30:00+03:00' }] }), false);
});

test('mood detection uses expressed cues and ignores silence or neutral messages', () => {
  assert.equal(classifyMineMood('I am so exhausted, I need some sleep'), 'tired');
  assert.equal(classifyMineMood('Everything is overwhelming and stressful'), 'stressed');
  assert.equal(classifyMineMood('I feel lonely and sad today'), 'sad');
  assert.equal(classifyMineMood('Love you babe 🥰'), 'romantic');
  assert.equal(classifyMineMood('I had an amazing day and I am happy'), 'happy');
  assert.equal(classifyMineMood('Hi, how are you?'), null);
  assert.equal(classifyMineMood(''), null);
});

test('a mood expires at the end of its Kampala calendar day and falls back to neutral', () => {
  const sameDay = new Date('2026-12-13T18:00:00+03:00');
  const state = { mood: 'stressed', moodUpdatedAt: '2026-12-13T09:00:00+03:00' };
  assert.equal(getMineMoodForNow(state, sameDay), 'stressed');
  assert.equal(getMineMoodForNow(state, new Date('2026-12-14T00:01:00+03:00')), 'neutral');
  assert.equal(getMineMoodForNow({ mood: 'sad', moodUpdatedAt: '2026-12-12T23:59:00+03:00' }, sameDay), 'neutral');
  assert.equal(getMineMoodForNow({}, sameDay), 'neutral');
});

test('generated caring notes use the detected mood rather than a fixed generic line', () => {
  const stressed = createAppreciationCandidate([], { mood: 'stressed', random: () => 0 });
  const neutral = createAppreciationCandidate([], { mood: 'neutral', random: () => 0 });
  assert.match(stressed, /one thing at a time/i);
  assert.match(neutral, /peaceful/i);
});

test('personalization extracts only explicit safe interests from girlfriend incoming messages', () => {
  const topics = extractMinePersonalizationTopics([
    { persona: 'girlfriend', direction: 'incoming', content: 'I really love music and reading books.' },
    { persona: 'girlfriend', direction: 'incoming', content: 'I enjoy football.' },
    { persona: 'girlfriend', direction: 'outgoing', content: 'I love movies.' },
    { persona: 'test', direction: 'incoming', content: 'I love dancing and fashion.' }
  ]);
  assert.deepEqual(topics.map((topic) => topic.id), ['music', 'reading', 'sports']);
  assert.equal(topics.some((topic) => topic.id === 'dance' || topic.id === 'fashion'), false);
});

test('personalization ignores statements that do not clearly express her own interests', () => {
  assert.deepEqual(extractMinePersonalizationTopics([
    { persona: 'girlfriend', direction: 'incoming', content: 'My friend loves music. Music is everywhere.' },
    { persona: 'girlfriend', direction: 'incoming', content: 'Do you like football?' },
    { persona: 'test', direction: 'incoming', content: 'I love reading.' }
  ]), []);
});

test('personal touches are added only when safe girlfriend-only topics exist', () => {
  const touch = extractMinePersonalizationTopics([
    { persona: 'girlfriend', direction: 'incoming', content: 'I love photography.' }
  ]);
  const generated = createAppreciationCandidate([], { random: () => 0, personalTouches: touch });
  assert.match(generated, /capture a little moment/i);
  const generic = createAppreciationCandidate([], { random: () => 0 });
  assert.doesNotMatch(generic, /capture a little moment/i);
});
