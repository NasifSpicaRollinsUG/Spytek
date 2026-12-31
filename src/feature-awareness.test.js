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

test('automatic release alerts are never sent to private chats', async () => {
  let sends = 0;
  const socket = { sendMessage: async () => { sends += 1; } };
  assert.deepEqual(await processFeatureAwarenessAnnouncements(socket), {
    sent: 0, skipped: 0, delivery: 'status-only'
  });
  assert.equal(sends, 0);
});

test('private feature-alert wording is retired', () => {
  assert.equal(normalizeFeatureAnnouncement(), null);
});
