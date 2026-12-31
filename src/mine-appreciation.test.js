import test from 'node:test';
import assert from 'node:assert/strict';
import { sendMineAppreciationOnce, isAppreciationTooSimilar } from './mine-appreciation.js';

test('Mine proactive delivery refuses to send without a reasoning function', async () => {
  let sends = 0;
  const result = await sendMineAppreciationOnce({ sendMessage: async () => { sends += 1; } }, 'private-jid', {
    getHistory: async () => [],
    claim: async () => ({ claimed: true, entry: { id: 'one' } }),
    markDelivered: async () => {},
    recordEvent: async () => {}
  });
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'reasoning_unavailable');
  assert.equal(sends, 0);
});

test('Mine proactive delivery sends only a non-empty model-generated message', async () => {
  const sent = [];
  const events = [];
  let marked = null;
  const result = await sendMineAppreciationOnce({ sendMessage: async (jid, payload) => sent.push({ jid, payload }) }, 'private-jid', {
    getHistory: async () => [],
    claim: async (text, now, slot) => ({ claimed: true, entry: { id: 'claim-1' } }),
    markDelivered: async (id) => { marked = id; },
    recordEvent: async (event) => events.push(event),
    generateMessage: async () => 'I remembered you were working toward finishing your project. How is that going?'
  });
  assert.equal(result.sent, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.text, 'I remembered you were working toward finishing your project. How is that going?');
  assert.equal(marked, 'claim-1');
  assert.deepEqual(events, ['appreciation_claimed', 'appreciation_delivered']);
});

test('Mine proactive delivery skips empty or repetitive generated messages', async () => {
  let sends = 0;
  const result = await sendMineAppreciationOnce({ sendMessage: async () => { sends += 1; } }, 'private-jid', {
    getHistory: async () => [{ text: 'I hope you have a lovely day.' }],
    claim: async () => ({ claimed: true, entry: { id: 'claim-2' } }),
    markDelivered: async () => {},
    recordEvent: async () => {},
    generateMessage: async () => 'I hope you have a lovely day.'
  });
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'too_similar');
  assert.equal(sends, 0);
  assert.equal(isAppreciationTooSimilar('', []), true);
});
