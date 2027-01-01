import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUMAN_MIRROR_EXTRACTION_PROMPT,
  buildHumanMirrorExtractionInput,
  parseHumanMirrorUpdate
} from './human-mirror-learning.js';

test('independent memory extraction parses structured updates and null safely', () => {
  const update = { observations: [{ category: 'interest', value: 'enjoys wrestling', evidence: 'explicit', confidence: 0.96 }] };
  assert.deepEqual(parseHumanMirrorUpdate(JSON.stringify({ humanMirrorUpdate: update })), update);
  assert.equal(parseHumanMirrorUpdate('{"humanMirrorUpdate":null}'), null);
  assert.equal(parseHumanMirrorUpdate('ordinary model reply'), null);
  assert.equal(parseHumanMirrorUpdate('{"humanMirrorUpdate":'), null);
});

test('an explicit interest survives extraction parsing and state consolidation', async () => {
  const { createEmptyHumanMirrorState, mergeHumanMirrorUpdate, formatHumanMirrorUserProfile } = await import('./human-mirror-state.js');
  const extracted = parseHumanMirrorUpdate(JSON.stringify({
    humanMirrorUpdate: {
      observations: [{ category: 'interest', value: 'enjoys professional wrestling', evidence: 'explicit', confidence: 0.95 }]
    }
  }));
  const saved = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), extracted, Date.now());
  assert.equal(saved.observations.length, 1);
  assert.match(formatHumanMirrorUserProfile(saved), /enjoys professional wrestling/);
});

test('memory extraction input is bounded and includes existing profile for corrections', () => {
  const input = buildHumanMirrorExtractionInput({
    latestMessage: 'I actually prefer short replies.',
    transcript: Array.from({ length: 30 }, (_, i) => ({ role: 'user', text: 'message ' + i })),
    existingProfile: 'Communication: detailed',
    relevantHistory: 'Previously said wrestling is a favourite sport.'
  });
  assert.ok(input.length <= 6000);
  assert.match(input, /I actually prefer short replies/);
  assert.match(input, /Communication: detailed/);
  assert.match(input, /Previously said wrestling/);
  assert.doesNotThrow(() => JSON.parse(input));
  assert.match(HUMAN_MIRROR_EXTRACTION_PROMPT, /Never save passwords/);
});

test('profile display uses real newlines and includes all useful memory categories', async () => {
  const { formatHumanMirrorUserProfile, createEmptyHumanMirrorState } = await import('./human-mirror-state.js');
  const state = createEmptyHumanMirrorState();
  state.observations = [{ category: 'interest', value: 'enjoys wrestling', evidence: 'explicit', confidence: 0.96, updatedAt: Date.now() }];
  state.reasoningStances = [{ topic: 'topic', stance: 'position', evidenceBasis: 'evidence', sourceType: 'reasoned', confidence: 0.8, updatedAt: Date.now() }];
  state.openThreads = ['Finish project'];
  const profile = formatHumanMirrorUserProfile(state);
  assert.match(profile, /\n/);
  assert.doesNotMatch(profile, /\\n/);
  assert.match(profile, /enjoys wrestling/);
  assert.match(profile, /Reasoning stance/);
  assert.match(profile, /Open thread/);
});
