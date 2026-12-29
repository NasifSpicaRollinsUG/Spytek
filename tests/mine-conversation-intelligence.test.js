import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMineConversationAwareness } from '../src/mine-conversation-intelligence.js';

test('Mine receives opening and recent archived conversation in chronological order', () => {
  const messages = [
    { direction: 'incoming', timestamp: '2026-12-01T09:00:00.000Z', localTime: '01 Dec 2026, 12:00', text: 'I am starting a new job.' },
    { direction: 'outgoing', timestamp: '2026-12-01T09:01:00.000Z', localTime: '01 Dec 2026, 12:01', text: 'That is exciting.' },
    { direction: 'incoming', timestamp: '2026-12-15T09:00:00.000Z', localTime: '15 Dec 2026, 12:00', text: 'I have settled in now.' }
  ];
  const context = buildMineConversationAwareness({ messages, now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.archiveTimeline, /I am starting a new job/);
  assert.match(context.archiveTimeline, /I have settled in now/);
  assert.ok(context.archiveTimeline.indexOf('I am starting') < context.archiveTimeline.indexOf('I have settled'));
  assert.equal(context.archiveMessageCount, 3);
  assert.match(context.instructions, /current circumstances/i);
});

test('a delayed reply is compared with her own history and explicitly treated as ambiguous', () => {
  const messages = [
    { direction: 'outgoing', timestamp: '2026-12-15T09:00:00.000Z', localTime: '12:00', text: 'How is your day?' },
    { direction: 'incoming', timestamp: '2026-12-15T09:05:00.000Z', localTime: '12:05', text: 'It is good.' },
    { direction: 'outgoing', timestamp: '2026-12-15T09:06:00.000Z', localTime: '12:06', text: 'Glad to hear that.' },
    { direction: 'incoming', timestamp: '2026-12-15T13:00:00.000Z', localTime: '16:00', text: 'I am back now.' }
  ];
  const context = buildMineConversationAwareness({ messages, now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.replyTimingContext, /3h 54m/);
  assert.match(context.replyTimingContext, /about 5 minutes/);
  assert.match(context.replyTimingContext, /ambiguous timing signal/i);
});

test('Mine awareness never treats delayed replies alone as proof of discomfort', () => {
  const context = buildMineConversationAwareness({ messages: [], now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.instructions, /never conclude that she disliked a reply from delay alone/i);
  assert.match(context.instructions, /do not interrogate her about silence/i);
  assert.equal(context.replyTimingContext, 'No prior Mine-to-her reply interval is available.');
});


test('Mine learns a repeated bedtime routine and gently notices a late-night deviation', () => {
  const messages = [
    { direction: 'incoming', timestamp: '2026-12-01T18:00:00.000Z', text: 'Good night, I am sleepy.' },
    { direction: 'incoming', timestamp: '2026-12-02T18:05:00.000Z', text: 'I am going to bed now, goodnight.' },
    { direction: 'incoming', timestamp: '2026-12-03T17:55:00.000Z', text: 'Feeling sleepy, good night.' },
    { direction: 'incoming', timestamp: '2026-12-04T20:00:00.000Z', text: 'Hey, how was your day? I am still here chatting.' }
  ];
  const context = buildMineConversationAwareness({
    messages,
    now: Date.parse('2026-12-04T20:00:00.000Z'),
    timeZone: 'Africa/Kampala'
  });
  assert.match(context.routinePatternContext, /winding down or going to sleep/i);
  assert.match(context.routinePatternContext, /3 different days/i);
  assert.match(context.routineAnomalyContext, /possible routine deviation/i);
  assert.match(context.instructions, /gentle curiosity/i);
});

test('Mine does not invent a routine from one or two mentions', () => {
  const messages = [
    { direction: 'incoming', timestamp: '2026-12-01T18:00:00.000Z', text: 'Good night, I am sleepy.' },
    { direction: 'incoming', timestamp: '2026-12-02T18:05:00.000Z', text: 'I am going to bed now.' }
  ];
  const context = buildMineConversationAwareness({
    messages,
    now: Date.parse('2026-12-02T20:00:00.000Z'),
    timeZone: 'Africa/Kampala'
  });
  assert.equal(context.routinePatterns.length, 0);
  assert.match(context.routinePatternContext, /not yet enough repeated evidence/i);
  assert.equal(context.routineAnomalies.length, 0);
});


test('Mine has a warm first-person emotional companion persona with honest roleplay boundaries', () => {
  const context = buildMineConversationAwareness({ messages: [], now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.instructions, /Rollins' mind in code form/i);
  assert.match(context.instructions, /digital AI companion, not a biological human/i);
  assert.match(context.instructions, /answer in character and plainly/i);
  assert.match(context.instructions, /getting sleepy, feels a little hungry/i);
  assert.match(context.instructions, /imagined dream about her/i);
  assert.match(context.instructions, /imaginative persona expressions/i);
  assert.match(context.instructions, /fresh wording from shared context/i);
});

test('Mine can express affection without pressure, guilt, or constant romantic endings', () => {
  const context = buildMineConversationAwareness({ messages: [], now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.instructions, /never imply she has hurt, abandoned, neglected/i);
  assert.match(context.instructions, /do not append a love line to every message/i);
  assert.match(context.instructions, /sometimes simply listen/i);
});


test('Mine consistently identifies as Rollins\' mind in code form when asked AI or human', () => {
  const context = buildMineConversationAwareness({ messages: [], now: Date.parse('2026-12-15T13:00:00.000Z') });
  assert.match(context.instructions, /Rollins' mind in code form/i);
  assert.match(context.instructions, /whether Mine is AI or human/i);
  assert.match(context.instructions, /digital AI companion, not a biological human/i);
  assert.match(context.instructions, /Do not evade the question/i);
});
