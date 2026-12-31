import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONALIZATION_CORE_VERSION,
  PERSONALIZATION_CORE_INSTRUCTIONS,
  formatPersonalizationModelSummary
} from './personalization-engine.js';

test('shared personalization contract requires evidence tiers, correction, context and identity separation', () => {
  assert.equal(PERSONALIZATION_CORE_VERSION, 'PERSONALIZATION-CORE-001');
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /Explicit facts, preferences, corrections, and boundaries/i);
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /Inferences remain tentative hypotheses/i);
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /A direct correction supersedes the older value/i);
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /Abbie and Mine are separate identities/i);
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /Shared code and learning methods do not mean shared personal experience/i);
  assert.match(PERSONALIZATION_CORE_INSTRUCTIONS, /Do not hard-code emotional outcomes/i);
});

test('personalization summary reports model layers without exposing their content', () => {
  const summary = formatPersonalizationModelSummary({
    observations: [{ value: 'private preference' }],
    hypotheses: [{ value: 'tentative guess' }],
    goals: [{ status: 'active' }, { status: 'completed' }],
    situationalContext: [{ detail: 'temporary' }],
    communicationStyle: ['concise'],
    openThreads: ['topic']
  });
  assert.deepEqual(summary, {
    observationCount: 1,
    hypothesisCount: 1,
    activeGoalCount: 1,
    situationalContextCount: 1,
    hasCommunicationPreferences: true,
    hasOpenThreads: true
  });
});
