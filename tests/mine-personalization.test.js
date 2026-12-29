import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMinePreference,
  parseMineChatPreference,
  mergeMinePreferenceProfile,
  normalizeMinePreferenceProfile,
  formatMinePreferenceContext,
  parseMineEmojiPreference,
  normalizeMineReply
} from '../src/mine-personalization.js';

test('Mine learns explicit likes, dislikes and interaction preferences from natural phrasing', () => {
  const examples = [
    ['I love listening to gospel music.', 'positive', 'music'],
    ['I really enjoy funny movies.', 'positive', 'entertainment'],
    ['I prefer short messages.', 'positive', 'communication'],
    ["I don't like being called babe.", 'negative', 'affection'],
    ['Please don’t pressure me when I need space.', 'negative', 'boundaries'],
    ['I feel supported when someone listens first.', 'positive', 'support'],
    ['I feel uncomfortable when you keep asking after I say no.', 'negative', 'boundaries'],
    ["Please avoid asking me the same thing repeatedly.", 'negative', 'boundaries'],
    ['Actually, I prefer it when you send a short goodnight message.', 'positive', 'communication']
  ];
  for (const [input, sentiment, category] of examples) {
    const result = extractMinePreference(input);
    assert.ok(result, input);
    assert.equal(result.sentiment, sentiment, input);
    assert.equal(result.category, category, input);
    assert.equal(result.evidence, 'explicit');
    assert.ok(result.confidence >= 0.9);
  }
});

test('Mine classifies common plural and inflected preference wording consistently', () => {
  const examples = [
    ['I feel supported when someone listens carefully.', 'support'],
    ['I prefer voice notes and messages.', 'communication'],
    ['I love gospel songs and playlists.', 'music'],
    ['I enjoy comedy films and funny shows.', 'entertainment'],
    ['I enjoy playing games and travelling.', 'activities'],
    ['I like funny jokes and teasing.', 'humour']
  ];
  for (const [input, category] of examples) {
    assert.equal(extractMinePreference(input)?.category, category, input);
  }
});

test('Mine does not turn silence, reaction or ambiguous statements into stored preferences', () => {
  for (const input of [
    'Okay',
    'That was funny 😂',
    'I am tired today.',
    'Maybe later.',
    'You are funny.',
    'I had a long day.'
  ]) {
    assert.equal(extractMinePreference(input), null, input);
  }
});

test('sensitive personal disclosures are not added to the preference profile', () => {
  assert.equal(extractMinePreference('I prefer to discuss my medical diagnosis privately.'), null);
  assert.equal(extractMinePreference('I love sharing my passwords with nobody.'), null);
});

test('explicit corrections supersede older preferences in the same category', () => {
  const first = extractMinePreference('I love long conversations.');
  const correction = extractMinePreference('Actually, I prefer short conversations.');
  const merged = mergeMinePreferenceProfile([], first);
  const corrected = mergeMinePreferenceProfile(merged, correction);
  assert.equal(corrected.length, 1);
  assert.equal(corrected[0].text, 'Actually, I prefer short conversations');
  assert.equal(corrected[0].correction, true);
});

test('profile normalization rejects weak, malformed and duplicate observations', () => {
  const normalized = normalizeMinePreferenceProfile([
    { text: 'I love music', category: 'music', sentiment: 'positive', evidence: 'explicit', confidence: 0.98 },
    { text: 'I love music', category: 'music', sentiment: 'positive', evidence: 'explicit', confidence: 0.98 },
    { text: 'Maybe she likes music', category: 'music', sentiment: 'positive', evidence: 'repeated', confidence: 0.8 },
    { text: 'I prefer short messages', category: 'communication', sentiment: 'positive', evidence: 'explicit', confidence: 0.6 }
  ]);
  assert.equal(normalized.length, 1);
});

test('Mine prompt context includes explicit preferences and labels discovery answers as context', () => {
  const context = formatMinePreferenceContext({
    preferenceProfile: [extractMinePreference("I don't like repeated questions.")],
    pairing: { answers: { interests: 'I enjoy music and comedy films.' } }
  });
  assert.ok(context.some((line) => line.includes('Explicitly dislikes/avoids')));
  assert.ok(context.some((line) => line.includes('not automatically a lasting preference')));
});

test('legacy chat preferences remain available after profile upgrade', () => {
  const context = formatMinePreferenceContext({ chatPreferences: ['Warm and playful conversations'] });
  assert.ok(context.some((line) => line.includes('Warm and playful conversations')));
});


test('Mine emoji preference is opt-in and pairing yes/no is interpreted only in pairing', () => {
  assert.equal(parseMineEmojiPreference('I like emojis.'), 'on');
  assert.equal(parseMineEmojiPreference('Please use emojis sometimes.'), 'on');
  assert.equal(parseMineEmojiPreference("I don't like emojis."), 'off');
  assert.equal(parseMineEmojiPreference('Yes', { pairingAnswer: true }), 'on');
  assert.equal(parseMineEmojiPreference('No, keep it simple', { pairingAnswer: true }), 'off');
  assert.equal(parseMineEmojiPreference('Yes'), null);
  assert.equal(parseMineEmojiPreference('I am hungry'), null);
});

test('Mine outbound enforcement removes emojis by default and repetitive greeting prefixes', () => {
  assert.equal(normalizeMineReply("Hey there! 🌸 What's up?", { incomingText: "I'm hungry" }), "What's up?");
  assert.equal(normalizeMineReply('Hi babe 😊, eat something first.', { incomingText: "I'm hungry" }), 'eat something first.');
  assert.equal(normalizeMineReply('That sounds lovely 🌸', { emojiPreference: 'on' }), 'That sounds lovely 🌸');
  assert.equal(normalizeMineReply('Hello! How are you?', { incomingText: 'Hi, how are you?' }), 'How are you?');
  assert.equal(normalizeMineReply('Hey, babe! What are you doing?', { incomingText: 'Hi' }), 'What are you doing?');
  assert.equal(normalizeMineReply('Hi there! I am well.', { incomingText: 'Hello' }), 'I am well.');
});
