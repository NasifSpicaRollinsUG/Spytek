import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTONOMY_SETTINGS,
  normalizeAutonomySettings,
  parseAutonomyDecision,
  MAX_STATUS_POSTS_PER_DAY,
  getKampalaDateKey,
  getStatusPostsToday,
  canPublishStatusToday,
  recordStatusPostForDay
} from '../src/autonomy-engine.js';

test('autonomy keeps Status publishing disabled until explicit approval and audience readiness', () => {
  const settings = normalizeAutonomySettings();
  assert.equal(settings.enabled, true);
  assert.equal(settings.scope, 'all_authorized');
  assert.equal(settings.statusAutoPublish, false);
  assert.equal(settings.statusPublisherAuthorized, false);
  assert.equal(settings.statusAudienceReady, false);
  assert.equal(MAX_STATUS_POSTS_PER_DAY, 5);
  assert.deepEqual(settings.lastGroupActions, {});
  assert.deepEqual(settings.audit, []);
  assert.equal(DEFAULT_AUTONOMY_SETTINGS.enabled, true);
});

test('autonomy settings fail closed for malformed collections and preserve emergency stop', () => {
  const settings = normalizeAutonomySettings({
    enabled: false,
    statusAutoPublish: false,
    scope: 'unrestricted',
    lastGroupActions: [],
    audit: 'not-an-array'
  });
  assert.equal(settings.enabled, false);
  assert.equal(settings.statusAutoPublish, false);
  assert.equal(settings.scope, 'all_authorized');
  assert.deepEqual(settings.lastGroupActions, {});
  assert.deepEqual(settings.audit, []);
});

test('planner accepts only known action types and bounded content', () => {
  assert.deepEqual(
    parseAutonomyDecision(JSON.stringify({ action: 'group_text', text: 'A friendly question for the group today?' })),
    { action: 'group_text', text: 'A friendly question for the group today?', prompt: '' }
  );
  assert.equal(parseAutonomyDecision('{"action":"delete_messages","text":"delete"}'), null);
  assert.equal(parseAutonomyDecision('not json'), null);
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'status_text', text: 'short' })), null);
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'status_image', prompt: 'short' })), null);
});

test('legacy status enablement cannot bypass owner approval and audience readiness', () => {
  assert.equal(normalizeAutonomySettings({ statusAutoPublish: true }).statusAutoPublish, false);
  assert.equal(normalizeAutonomySettings({ statusAutoPublish: true, statusPublisherAuthorized: true }).statusAutoPublish, false);
  assert.equal(normalizeAutonomySettings({ statusAutoPublish: true, statusPublisherAuthorized: true, statusPublisherApprovalVersion: 1, statusAudienceReady: true }).statusAutoPublish, true);
});

test('Status quota is a maximum of five per Kampala calendar day, not a 24-hour target', () => {
  const first = new Date('2026-12-31T02:00:00.000Z');
  const second = new Date('2026-12-31T14:00:00.000Z');
  assert.equal(getKampalaDateKey(first), '2026-12-31');
  let state = normalizeAutonomySettings();
  assert.equal(MAX_STATUS_POSTS_PER_DAY, 5);
  assert.equal(canPublishStatusToday(state, first), true);
  state = recordStatusPostForDay(state, first);
  assert.equal(getStatusPostsToday(state, second), 1);
  assert.equal(canPublishStatusToday(state, second), true);
  state = recordStatusPostForDay(state, second);
  state = recordStatusPostForDay(state, second);
  state = recordStatusPostForDay(state, second);
  assert.equal(getStatusPostsToday(state, second), 4);
  assert.equal(canPublishStatusToday(state, second), true);
  state = recordStatusPostForDay(state, second);
  assert.equal(getStatusPostsToday(state, second), 5);
  assert.equal(canPublishStatusToday(state, second), false);
  assert.equal(recordStatusPostForDay(state, second), null);
});

test('Status format is photo-only or skip; text-only decisions are rejected', () => {
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'status_text', text: 'A considered thought worth sharing today.' })), null);
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'status_image', text: 'A thoughtful caption to accompany this image.', prompt: 'A creative abstract visual about curiosity' })).action, 'status_image');
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'status_image', prompt: 'A creative abstract visual about curiosity' })).action, 'status_image');
  assert.equal(parseAutonomyDecision(JSON.stringify({ action: 'none' })).action, 'none');
});

test('planner accepts fenced JSON and rejects arrays or unsupported actions', () => {
  const result = parseAutonomyDecision('```json\n{"action":"none"}\n```');
  assert.deepEqual(result, { action: 'none', text: '', prompt: '' });
  assert.equal(parseAutonomyDecision('[]'), null);
  assert.equal(parseAutonomyDecision('{"action":"private_broadcast","text":"hello there"}'), null);
});

test('planner never accepts unbounded generated strings', () => {
  assert.equal(parseAutonomyDecision(JSON.stringify({
    action: 'group_audio',
    text: 'a'.repeat(901)
  })), null);
});


test('autonomy keeps the Status decision cadence independent from group activity cadence', () => {
  const lastStatusCycleAt = '2027-01-01T10:00:00.000Z';
  const settings = normalizeAutonomySettings({ lastStatusCycleAt });
  assert.equal(settings.lastStatusCycleAt, lastStatusCycleAt);
});
