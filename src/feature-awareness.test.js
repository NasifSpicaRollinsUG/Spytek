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

test('feature announcement uses the exact short release alert', () => {
  assert.equal(normalizeFeatureAnnouncement(), ' New Abbie Updates, use !updates to check out.');
});
