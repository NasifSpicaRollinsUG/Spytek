import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startMinePairing,
  getMinePairingIntroduction,
  getMinePairingPrompt,
  advanceMinePairing,
  formatMinePairingStorage
} from '../src/mine-pairing.js';

test('Mine introduces gradual getting-to-know-you conversation, not a questionnaire', () => {
  const state = startMinePairing(new Date('2026-12-15T10:00:00.000Z'));
  const intro = getMinePairingIntroduction();
  assert.equal(state.status, 'in_progress');
  assert.match(intro, /chat style right from the start/i);
  assert.match(intro, /do you like emojis/i);
  assert.match(intro, /keep my replies short/i);
  assert.doesNotMatch(intro, /six questions|questionnaire|fill this out/i);
  assert.doesNotMatch(intro, /what would you like me to call you/i);
  assert.match(getMinePairingPrompt(state), /do you like emojis/i);
});

test('Mine asks at most one gentle discovery question every two substantial replies', () => {
  let state = startMinePairing();
  let result = advanceMinePairing(state, 'I have had a busy week at work and my evenings are usually quiet.');
  state = result.state;
  assert.equal(result.reply, '');
  result = advanceMinePairing(state, 'I spend some time with my little cat when I get home; it makes evenings peaceful.');
  state = result.state;
  assert.match(result.reply, /what have you been enjoying lately/i);
  assert.deepEqual(state.askedTopics, ['chatStyle', 'interests']);
  assert.equal(state.lastQuestionTopic, 'interests');
});

test('Mine skips topics she has already volunteered naturally', () => {
  let state = startMinePairing();
  state = advanceMinePairing(state, 'I love music, films and travelling; those are my favourite things.').state;
  const result = advanceMinePairing(state, 'I have also been busy with work and my daily routine lately.');
  assert.doesNotMatch(result.reply, /what have you been enjoying lately/i);
  assert.equal(result.state.coveredTopics.includes('interests'), true);
  assert.equal(result.state.coveredTopics.includes('everydayLife'), true);
});

test('Mine does not append personal discovery questions to direct questions, short replies, or urgent messages', () => {
  let state = startMinePairing();
  state = advanceMinePairing(state, 'I have had a difficult week and I am trying to get through it.').state;
  let result = advanceMinePairing(state, 'Can you help me understand what I should do next?');
  assert.equal(result.reply, '');
  state = result.state;
  result = advanceMinePairing(state, 'Okay');
  assert.equal(result.reply, '');
  state = result.state;
  result = advanceMinePairing(state, 'This is an emergency, I need help right now.');
  assert.equal(result.reply, '');
});

test('Skipping or declining a personal topic never blocks ordinary conversation', () => {
  const state = startMinePairing();
  const result = advanceMinePairing(state, 'rather not say');
  assert.equal(result.reply, '');
  assert.equal(result.completed, false);
  assert.equal(result.state.status, 'in_progress');
});

test('Mine keeps learning open-ended after the initial discovery topics are explored', () => {
  let state = startMinePairing();
  const answers = [
    'My day starts with work and a quiet morning routine.',
    'I love music and movies, especially comedy films.',
    'My friends say I am a quiet and funny person.',
    'I like warm conversations and playful texting.',
    'Honesty and trust are important values to me.',
    'When stressed I prefer someone to listen and support me.',
    'I need privacy and space and dislike being pressured.',
    'My family and close friends mean a lot to me.',
    'I dream of building a better future and travelling.',
    'My favourite comfort food makes my day better.',
    'I laugh at silly jokes and comedy.',
    'I grew up in a small town and loved my childhood.'
  ];
  for (const answer of answers) state = advanceMinePairing(state, answer).state;
  assert.equal(state.status, 'in_progress');
  assert.ok(state.coveredTopics.length >= 12);
  assert.equal(state.observations.length, 12);
});

test('owner pairing storage view shows learned topics, answers and preferences without identifiers', () => {
  const output = formatMinePairingStorage({
    displayName: 'Bella',
    chatPreferences: ['Warm and playful', 'Avoid repeated questions'],
    pairing: {
      status: 'in_progress',
      step: 2,
      startedAt: '2026-12-15T10:00:00.000Z',
      completedAt: null,
      coveredTopics: ['interests'],
      askedTopics: ['everydayLife'],
      answers: { interests: 'Music and films' },
      observations: [{ text: 'I love music and films.', at: '2026-12-15T10:02:00.000Z', topics: ['interests'] }]
    },
    jid: 'private-number-must-not-appear'
  });
  assert.match(output, /Pairing status: in progress/);
  assert.match(output, /Music and films/);
  assert.match(output, /Avoid repeated questions/);
  assert.doesNotMatch(output, /private-number-must-not-appear/);
});

test('owner pairing storage view handles an empty pairing record safely', () => {
  const output = formatMinePairingStorage({});
  assert.match(output, /Pairing status: not started/);
  assert.match(output, /No pairing answers have been stored yet/);
  assert.match(output, /Mine display name: \(default name\)/);
});


test('owner profile view shows structured explicit preferences and accurate discovery progress', () => {
  const output = formatMinePairingStorage({
    chatPreferences: ['Warm conversations'],
    preferenceProfile: [{
      text: "I don't like repeated questions",
      category: 'communication',
      sentiment: 'negative',
      evidence: 'explicit',
      confidence: 0.98
    }],
    pairing: { status: 'in_progress', step: 2, answers: {} }
  });
  assert.match(output, /Discovery prompts offered: 2\/13/);
  assert.match(output, /STRUCTURED EXPLICIT PREFERENCES/);
  assert.match(output, /dislikes\/avoids \[communication; 98% confidence\]/);
});


test('Mine discovery does not retain sensitive disclosures or contact details as profile notes', () => {
  let state = startMinePairing();
  state = advanceMinePairing(state, 'My medical diagnosis is something I prefer to keep private.').state;
  assert.equal(state.observations.length, 0);
  assert.deepEqual(state.answers, {});
  state = advanceMinePairing(state, 'My email address is person@example.com and I use it every day.').state;
  assert.equal(state.observations.length, 0);
});


test('Mine stores a natural answer to the initial chat-style question even without matching keywords', () => {
  const initial = startMinePairing(new Date('2026-12-16T08:00:00.000Z'));
  const result = advanceMinePairing(initial, 'Not really, keep it simple.');
  assert.ok(result.state.coveredTopics.includes('chatStyle'));
  assert.equal(result.state.answers.chatStyle, 'Not really, keep it simple.');
});
