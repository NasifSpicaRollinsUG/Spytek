import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMineIntegratedTurnContext } from '../src/mine-integrated-context.js';

test('short answer continues the immediately preceding question rather than resetting the topic', () => {
  const context = buildMineIntegratedTurnContext({
    latestMessage: 'Nothing much',
    transcript: [
      { role: 'user', text: 'Do you know about Peninah?' },
      { role: 'assistant', text: 'Of course, I know she is your close friend. What is happening with her?' }
    ]
  });
  assert.equal(context.activeTopicMode, 'continue_previous_question');
  assert.match(context.instructions, /short reply following Mine’s previous question/i);
  assert.match(context.instructions, /do not restart the conversation/i);
});

test('direct questions and urgent messages suppress pairing discovery', () => {
  const pairingState = { status: 'in_progress' };
  const direct = buildMineIntegratedTurnContext({
    latestMessage: 'Can you help me understand this?',
    pairingState,
    pairingSuggestion: 'What kind of music do you enjoy?'
  });
  assert.equal(direct.pairingMode, 'background_only');
  assert.match(direct.instructions, /Do not introduce a pairing\/discovery question/i);

  const urgent = buildMineIntegratedTurnContext({
    latestMessage: 'This is an emergency, help me now',
    pairingState,
    pairingSuggestion: 'What kind of music do you enjoy?'
  });
  assert.equal(urgent.pairingMode, 'background_only');
  assert.match(urgent.instructions, /drop all pairing/i);
});

test('pairing is offered as optional context, never a second appended message', () => {
  const context = buildMineIntegratedTurnContext({
    latestMessage: 'I have been enjoying music after work lately.',
    transcript: [{ role: 'assistant', text: 'I am glad you have been enjoying your week.' }],
    pairingState: { status: 'in_progress' },
    pairingSuggestion: 'What have you been enjoying lately?'
  });
  assert.equal(context.pairingMode, 'optional_natural_discovery');
  assert.match(context.instructions, /Pairing is background learning/i);
  assert.match(context.instructions, /Usually use one short sentence/);
  assert.match(context.instructions, /under 30 words/);
  assert.match(context.instructions, /Never append a pairing prompt after your answer/);
});

test('recent preferences and replies are bounded and supplied for repetition control', () => {
  const context = buildMineIntegratedTurnContext({
    latestMessage: 'I prefer shorter replies.',
    transcript: [{ role: 'assistant', text: 'Hey sweetheart! How are you?' }],
    preferences: ['Explicit preference: concise replies']
  });
  assert.equal(context.preferenceCount, 1);
  assert.match(context.instructions, /concise replies/);
  assert.match(context.instructions, /Recent Mine replies for repetition control/);
});

test('rebuilds the active topic from the durable archive after a process restart', () => {
  const context = buildMineIntegratedTurnContext({
    latestMessage: 'Nothing much',
    archiveTimeline: [
      '[16 Dec 2026, 12:29 Africa/Kampala; Her] Do you know about Peninah?',
      '[16 Dec 2026, 12:29 Africa/Kampala; Mine] Of course, I know she is your close friend. What is happening with her?'
    ].join('\n')
  });
  assert.equal(context.activeTopicMode, 'continue_previous_question');
  assert.match(context.instructions, /Previous question to continue/);
});


test('pairing starts with a concise emoji and reply-length preference question', async () => {
  const { startMinePairing, getMinePairingPrompt, advanceMinePairing } = await import('../src/mine-pairing.js');
  const state = startMinePairing(new Date('2026-12-16T08:00:00.000Z'));
  assert.equal(state.lastQuestionTopic, 'chatStyle');
  assert.deepEqual(state.askedTopics, ['chatStyle']);
  assert.match(getMinePairingPrompt(state), /do you like emojis/i);
  assert.match(getMinePairingPrompt(state), /keep my replies short/i);
  const result = advanceMinePairing(state, 'I like a few emojis, and please keep replies short.');
  assert.ok(result.state.coveredTopics.includes('chatStyle'));
  assert.match(result.state.answers.chatStyle, /few emojis/i);
  assert.match(result.state.answers.chatStyle, /replies short/i);
});


test('the first chat-style question is required on the opening conversation turn', () => {
  const context = buildMineIntegratedTurnContext({
    latestMessage: 'Hi there',
    pairingState: { status: 'in_progress', turnCount: 0, lastQuestionTopic: 'chatStyle' },
    pairingSuggestion: 'Do you like emojis, and should I keep my replies short?'
  });
  assert.match(context.instructions, /REQUIRED FIRST-CHAT STYLE CHECK/);
  assert.match(context.instructions, /answer her message first/);
});
