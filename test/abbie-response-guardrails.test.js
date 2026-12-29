import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldAbbieResearchQuestion, ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS } from '../src/abbie-response-guardrails.js';

test('routes military and defence questions to evidence retrieval', () => {
  assert.equal(shouldAbbieResearchQuestion('What do you know about Uganda military?'), true);
  assert.equal(shouldAbbieResearchQuestion('When was the UPDF established?'), true);
  assert.equal(shouldAbbieResearchQuestion('How many active troops are currently in the army?'), true);
});

test('routes historical, legal, medical and technical specialist questions', () => {
  for (const question of [
    'When was the constitution adopted?',
    'What does this medical diagnosis mean?',
    'How does this API authenticate requests?',
    'What is the history of this institution?'
  ]) assert.equal(shouldAbbieResearchQuestion(question), true, question);
});

test('does not research ordinary small talk or statements', () => {
  assert.equal(shouldAbbieResearchQuestion('How are you doing today?'), false);
  assert.equal(shouldAbbieResearchQuestion('Christmas vibe'), false);
  assert.equal(shouldAbbieResearchQuestion('Good'), false);
  assert.equal(shouldAbbieResearchQuestion('That sounds lovely'), false);
});

test('Abbie reliability policy resolves identity and privacy contradictions', () => {
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /fictional character framing is 16 years old/);
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /no real human age/);
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /cannot share private contact details/);
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /connect a person to him/);
});

test('Abbie reliability policy requires evidence and capability honesty', () => {
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /military, government/);
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /omit unsupported numbers/);
  assert.match(ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS, /only source of truth/);
});
