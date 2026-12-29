import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAbbieConversationAwareness, parseAbbieFastMemoryMessages } from '../src/abbie-conversation-awareness.js';

test('Abbie parses only bounded, timestamped messages from its own fast-recall excerpt', () => {
  const messages = parseAbbieFastMemoryMessages([
    '[16 Dec 2026, 12:00; ISO 2026-12-16T09:00:00.000Z] User: Hello',
    '[16 Dec 2026, 12:01; ISO 2026-12-16T09:01:00.000Z] Spi_tech: Hi there',
    '[invalid] User: ignore this'
  ].join('\n'));
  assert.equal(messages.length, 2);
  assert.equal(messages[0].direction, 'incoming');
  assert.equal(messages[1].direction, 'outgoing');
  assert.equal(messages[0].timestamp, '2026-12-16T09:00:00.000Z');
  assert.equal(messages[1].timestamp, '2026-12-16T09:01:00.000Z');
});

test('Abbie awareness learns tentative routines only after three separate days', () => {
  const messages = [
    { direction: 'incoming', timestamp: '2026-12-01T18:00:00.000Z', text: 'Good night, I am sleepy.' },
    { direction: 'incoming', timestamp: '2026-12-02T18:05:00.000Z', text: 'I am going to bed now.' },
    { direction: 'incoming', timestamp: '2026-12-03T17:55:00.000Z', text: 'Feeling sleepy, good night.' }
  ];
  const context = buildAbbieConversationAwareness({ messages, now: Date.parse('2026-12-03T20:00:00.000Z'), timeZone: 'Africa/Kampala' });
  assert.equal(context.routinePatterns.length, 1);
  assert.match(context.instructions, /at least three separate days/i);
  assert.match(context.instructions, /never a fact about what the person is doing offline/i);
});

test('Abbie awareness does not infer emotion or intent from delayed replies', () => {
  const context = buildAbbieConversationAwareness({ messages: [
    { direction: 'outgoing', timestamp: '2026-12-15T09:00:00.000Z', text: 'How is your day?' },
    { direction: 'incoming', timestamp: '2026-12-15T13:00:00.000Z', text: 'I am back now.' }
  ], now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.replyTimingContext, /4h/);
  assert.match(context.replyTimingContext, /Timing alone is ambiguous/i);
  assert.match(context.instructions, /Never infer dislike, rejection, distress, consent, or availability/i);
});

test('Abbie awareness handles empty and sparse archives without fabricating patterns', () => {
  const context = buildAbbieConversationAwareness({ messages: [] });
  assert.equal(context.messageCount, 0);
  assert.equal(context.routinePatterns.length, 0);
  assert.match(context.instructions, /not enough recent evidence/i);
});

test('Abbie preserves a short answer to its immediately preceding question', () => {
  const context = buildAbbieConversationAwareness({
    latestMessage: 'Nothing much',
    transcript: [
      { role: 'user', text: 'How was your day?' },
      { role: 'assistant', text: 'It was good. What have you been up to?' }
    ]
  });
  assert.equal(context.activeTopicMode, 'continue_previous_question');
  assert.match(context.instructions, /short answer to Abbie’s immediately preceding question/i);
  assert.match(context.instructions, /do not restart the conversation/i);
});
