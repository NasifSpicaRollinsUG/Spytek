import test from 'node:test';
import assert from 'node:assert/strict';
import { createHumanResponse } from '../src/human-response-engine.js';

test('answers ordinary greetings locally with natural variation', () => {
  const result = createHumanResponse('hi');
  assert.ok(result);
  assert.equal(result.intent, 'greeting');
  assert.ok(result.reply.length > 0);
});

test('does not intercept factual or ambiguous questions', () => {
  for (const message of ['What time is it?', 'Are you okay?', 'How does photosynthesis work?', 'Can you help me?']) {
    assert.equal(createHumanResponse(message), null, message);
  }
});

test('responds to direct profanity without the generic apology fallback', () => {
  const result = createHumanResponse('Fuck you.');
  assert.ok(result);
  assert.match(result.reply, /fuck you too/i);
  assert.doesNotMatch(result.reply, /sorry|how can i help/i);
});

test('uses conversation history to disengage from repeated hostility', () => {
  const result = createHumanResponse('Fuck you.', {
    continuity: { repeatedProvocation: true, provocationCount: 3 }
  });
  assert.ok(result);
  assert.doesNotMatch(result.reply, /fuck you too/i);
  assert.match(result.reply, /insult|respectful|properly/i);
});

test('handles friendly banter with playful confidence', () => {
  const result = createHumanResponse('You idiot 😂');
  assert.ok(result);
  assert.match(result.reply, /rude|attitude|relax/i);
});

test('keeps greetings short and does not append a forced question', () => {
  const result = createHumanResponse('hello');
  assert.ok(result);
  assert.doesNotMatch(result.reply, /\?$/);
});

test('preserves the separate Mine persona', () => {
  assert.equal(createHumanResponse('hi', { persona: 'mine' }), null);
});

test('lets the existing self-learning path study an unfamiliar late-night greeting context', () => {
  assert.equal(createHumanResponse('hi', { timeContext: { period: 'late night around midnight' } }), null);
  assert.ok(createHumanResponse('hi', {
    timeContext: { period: 'late night around midnight' },
    lessons: [{ scenario: 'short greeting etiquette', category: 'greeting', lesson: 'Use a concise greeting.' }]
  }));
});

test('keeps nuanced affection on the contextual reasoning path', () => {
  assert.equal(createHumanResponse('love you'), null);
  assert.equal(createHumanResponse('you are so sweet'), null);
});

test('keeps ordinary how-are-you check-ins on Abbie local response path', () => {
  const result = createHumanResponse('How are you doing');
  assert.ok(result);
  assert.equal(result.intent, 'social_check_in');
  assert.ok(result.reply.length > 0);
});

test('still routes factual how-questions to contextual reasoning', () => {
  assert.equal(createHumanResponse('How does photosynthesis work?'), null);
});
