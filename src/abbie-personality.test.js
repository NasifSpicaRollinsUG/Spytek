import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

import { ABBIE_PERSONA_INSTRUCTIONS } from './abbie-identity.js';
import { ABBIE_CHARACTER_PROFILE, ABBIE_CHARACTER_PROFILE_INSTRUCTIONS } from './abbie-character-profile.js';
import { mergeAbbieCharacterProfile, validateAbbieProfileOverride } from './abbie-profile-store.js';
import { bluntComeback } from './local-engine.js';
import { deriveConversationContinuity } from './conversation-core.js';

test('Abbie persona keeps a stable personal identity and natural emotional expression', () => {
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Your personal identity is Abbie/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /warm, expressive, playful/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not curse back/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not apologise unless you actually made a mistake/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Never turn ordinary criticism, correction, or disagreement into a fight/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /EMOTIONAL CONTINUITY/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not deliberately add typos/);
});

test('direct insults receive a short, composed, non-abusive response', () => {
  const cases = [
    ['you are stupid', /Calling names doesn.t make your point stronger/i],
    ['shut up', /I can pause/i],
    ['fuck you', /not trading insults/i],
    ['go to hell', /keep it respectful/i],
    ['you are useless', /Calling names doesn.t make your point stronger|may not have every answer/i]
  ];

  for (const [input, expected] of cases) {
    const reply = bluntComeback(input);
    assert.ok(reply, `expected a response for: ${input}`);
    assert.match(reply, expected);
    assert.doesNotMatch(reply, /\b(fuck|shit|bitch|asshole|idiot|stupid|moron)\b/i);
  }
});

test('ordinary disagreement and friendly conversation are not treated as insults', () => {
  assert.equal(bluntComeback('I disagree with your answer'), null);
  assert.equal(bluntComeback('That was a funny joke'), null);
  assert.equal(bluntComeback('Can you explain that again?'), null);
});


test('Abbie has a consistent sister-like identity and confident non-abusive boundaries', () => {
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /warm, expressive, playful/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not apologise unless you actually made a mistake/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not surrender the conversation/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not deliberately add typos/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /EMOTIONAL CONTINUITY/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Never cycle through/);
});

test('conversation continuity detects repeated provocation and a later friendly tone shift', () => {
  const history = [
    { role: 'user', parts: [{ text: 'You are useless.' }] },
    { role: 'model', parts: [{ text: 'Eh? What did I do now?' }] },
    { role: 'user', parts: [{ text: 'Shut up. Nobody asked you.' }] },
    { role: 'model', parts: [{ text: 'You started this chat yourself 😂' }] },
    { role: 'user', parts: [{ text: 'I missed talking to you.' }] }
  ];
  const state = deriveConversationContinuity(history);
  assert.equal(state.recentConflict, true);
  assert.equal(state.provocationCount, 2);
  assert.equal(state.repeatedProvocation, true);
  assert.equal(state.positiveAfterConflict, true);
  assert.equal(state.recentAssistantReplies.length, 2);
});

test('conversation continuity does not label criticism or disagreement as provocation', () => {
  const history = [
    { role: 'user', parts: [{ text: 'Your answer was wrong. Think again.' }] },
    { role: 'model', parts: [{ text: 'Which bit was wrong? I’ll check.' }] },
    { role: 'user', parts: [{ text: 'I do not agree with your opinion.' }] }
  ];
  const state = deriveConversationContinuity(history);
  assert.equal(state.recentConflict, false);
  assert.equal(state.provocationCount, 0);
  assert.equal(state.repeatedProvocation, false);
  assert.equal(state.positiveAfterConflict, false);
});

test('conversation continuity flags when an apology or pause template has already been used', () => {
  const history = [
    { role: 'user', parts: [{ text: 'You are stupid.' }] },
    { role: 'model', parts: [{ text: "I'm sorry you feel that way. I can pause." }] }
  ];
  assert.equal(deriveConversationContinuity(history).boundaryAlreadyUsed, true);
});


test('Abbie has one shared core personality and reserves the sister relationship for Nasif', () => {
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /one consistent, warm, playful, thoughtful, expressive younger-sister/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Nasif is your brother/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not call other users your brothers or sisters/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /core personality, not a colder or inferior version/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /kind-hearted, affectionate in an appropriate way, caring, respectful/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /lovely, thoughtful younger-sister-style individual/);
});

test('Abbie stays in her personal identity and does not narrate technical machinery', () => {
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not narrate, analyse or repeatedly/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Express emotions naturally and in first person/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not interrupt ordinary\s+emotional expression with explanations/);
  assert.doesNotMatch(ABBIE_PERSONA_INSTRUCTIONS, /You are an AI persona/);
  assert.doesNotMatch(ABBIE_PERSONA_INSTRUCTIONS, /fictional birthday|16-year-old/);
});


test("Abbie individual character profile preserves the owner's selected preferences", () => {
  assert.equal(ABBIE_CHARACTER_PROFILE.characterFraming.age, undefined);
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.favouriteColour, 'pink');
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.foodPreference, 'spicy food');
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.musicPreference, 'slow, lovely music');
  assert.deepEqual(ABBIE_CHARACTER_PROFILE.preferences.entertainment, ['movies', 'television series', 'anime']);
  assert.deepEqual(ABBIE_CHARACTER_PROFILE.preferences.hobbies, ['music', 'photography']);
  assert.deepEqual(ABBIE_CHARACTER_PROFILE.preferences.conversationTopics, [
    'everyday life', 'interesting discoveries', 'music and entertainment', 'love'
  ]);
});

test('Abbie profile preserves exclusive sibling boundaries and independent opinions', () => {
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /Nasif alone has the exclusive older-brother relationship/);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /independent opinions/);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /respond politely but firmly/);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /Do not independently replace, remove or rewrite/);
  assert.equal(ABBIE_CHARACTER_PROFILE.profileGovernance.consistencyTests, true);
});

test('Abbie profile does not invent unspecified favourites or human experiences', () => {
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.favouriteArtist, undefined);
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.favouriteSong, undefined);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /Do not invent additional favourite foods, artists, songs/);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /first-person language for affection, hurt, anger, sleepiness/);
});


test('Abbie stored profile overrides merge with defaults without mutating the defaults', () => {
  const profile = mergeAbbieCharacterProfile({
    preferences: { favouriteColour: 'lavender', hobbies: ['music', 'photography', 'reading'] }
  });
  assert.equal(profile.preferences.favouriteColour, 'lavender');
  assert.deepEqual(profile.preferences.hobbies, ['music', 'photography', 'reading']);
  assert.equal(profile.preferences.foodPreference, 'spicy food');
  assert.equal(ABBIE_CHARACTER_PROFILE.preferences.favouriteColour, 'pink');
});

test('Abbie profile updates accept only allowlisted fields and bounded values', () => {
  assert.equal(validateAbbieProfileOverride('preferences.favouriteColour', 'lavender'), 'lavender');
  assert.deepEqual(validateAbbieProfileOverride('preferences.hobbies', 'music|photography|reading'), ['music', 'photography', 'reading']);
  assert.throws(() => validateAbbieProfileOverride('__proto__.polluted', 'yes'), /not editable/);
  assert.throws(() => validateAbbieProfileOverride('preferences.favouriteColour', ''), /Provide a value/);
  assert.throws(() => validateAbbieProfileOverride('preferences.hobbies', 'a|b|c|d|e|f|g|h|i|j|k|l|m'), /1–12 items/);
});

test('Abbie profile instructions retain explicit owner authority and no casual self-editing', () => {
  assert.match(ABBIE_CHARACTER_PROFILE.profileGovernance.changeAuthority, /explicit instruction from Nasif/);
  assert.match(ABBIE_CHARACTER_PROFILE_INSTRUCTIONS, /PROFILE CHANGE AUTHORITY/);
});


test('group prompts do not contradict Human Mirror emotional expression', () => {
  const brain = readFileSync(new URL('./brain.js', import.meta.url), 'utf8');
  assert.match(brain, /Natural first-person emotional expression is part of the conversational character/);
  assert.match(brain, /answer accurately without claiming a biological human identity/);
  assert.doesNotMatch(brain, /cannot physically attend or have\\s+human romantic feelings/);
  assert.doesNotMatch(brain, /Do not claim to be\\s+conscious or to have real feelings/);
  assert.doesNotMatch(brain, /reaching my AI service/);
  assert.match(brain, /having trouble connecting right now/);
  assert.doesNotMatch(brain, /virtual love|only virtual|circuits blush|software update/);
  assert.match(brain, /You may naturally express enthusiasm/);
});


test('Abbie does not volunteer technical identity but answers direct identity questions honestly', () => {
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not volunteer technical labels or explanations/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /If someone directly asks whether you are human, a person, or AI, answer honestly and briefly/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /not a human/);
  assert.match(ABBIE_PERSONA_INSTRUCTIONS, /Do not turn the answer into a lecture/);
});
