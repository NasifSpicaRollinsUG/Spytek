import test from 'node:test';
import { normalizeFeatureAnnouncement } from './brain.js';
import assert from 'node:assert/strict';
import {
  FEATURE_AWARENESS_RELEASE_ID,
  VERIFIED_FEATURE_CAPABILITIES,
  formatVerifiedFeatureContext,
  processFeatureAwarenessAnnouncements
} from './feature-awareness.js';

test('feature awareness context contains only the maintained capability inventory', () => {
  const context = formatVerifiedFeatureContext();
  assert.ok(FEATURE_AWARENESS_RELEASE_ID);
  assert.ok(VERIFIED_FEATURE_CAPABILITIES.length > 0);
  assert.match(context, /VERIFIED SPYTEK CAPABILITY INVENTORY/);
  assert.match(context, /!updates/);
  assert.match(context, /!personalization show/);
  assert.match(context, /Abbie and Mine keep separate identities/);
});

test('feature announcement cycle safely skips when no WhatsApp socket is available', async () => {
  assert.deepEqual(await processFeatureAwarenessAnnouncements(null), { sent: 0, skipped: 0 });
});

test('feature announcement normalization tolerates harmless model formatting differences', () => {
  const result = normalizeFeatureAnnouncement('✨ Spytek has improved its personalised understanding.\nUse !updates to learn how it works!');
  assert.equal(result, '✨ Spytek has improved its personalised understanding. Use "!updates" to learn how it works.');
  assert.equal(normalizeFeatureAnnouncement('```text\nNew improvements are ready!\n```'), 'New improvements are ready! Use "!updates" to learn how it works.');
  assert.equal(normalizeFeatureAnnouncement('   '), null);
});
