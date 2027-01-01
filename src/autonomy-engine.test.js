import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAutonomySettings,
  buildStatusSendOptions,
  buildStatusImageContent,
  getKampalaDateKey,
  getStatusPostsToday,
  canPublishStatusToday,
  recordStatusPostForDay,
  MAX_STATUS_POSTS_PER_DAY,
  shouldEvaluateGroupAutonomy,
  parseAutonomyDecision
} from './autonomy-engine.js';

test('Status publishing requires the recorded owner approval and enable flag', () => {
  assert.equal(normalizeAutonomySettings({
    statusAutoPublish: true,
    statusPublisherAuthorized: false
  }).statusAutoPublish, false);
  assert.equal(normalizeAutonomySettings({
    statusAutoPublish: true,
    statusPublisherAuthorized: true,
    statusPublisherApprovalVersion: 1,
    statusAudienceReady: false
  }).statusAutoPublish, true);
});

test('autonomous group evaluations are cooled down even when the decision is none', () => {
  const now = Date.parse('2027-01-01T12:00:00.000Z');
  assert.equal(shouldEvaluateGroupAutonomy(null, now), true);
  assert.equal(shouldEvaluateGroupAutonomy('2027-01-01T11:00:00.000Z', now), false);
  assert.equal(shouldEvaluateGroupAutonomy('2026-12-31T11:59:59.000Z', now), true);
  assert.equal(shouldEvaluateGroupAutonomy('invalid-date', now), true);
});

test('group evaluation cooldown rejects invalid current timestamps', () => {
  assert.equal(shouldEvaluateGroupAutonomy(null, Number.NaN), false);
});

test('daily Status key follows the Kampala calendar rather than UTC', () => {
  const utcDate = new Date('2026-12-31T21:30:00.000Z');
  assert.equal(getKampalaDateKey(utcDate), '2027-01-01');
});

test('daily Status limit is a ceiling of five, not a posting target', () => {
  const now = new Date('2026-12-31T21:30:00.000Z');
  const settings = { statusPostsByDate: { '2027-01-01': 4 } };
  assert.equal(MAX_STATUS_POSTS_PER_DAY, 5);
  assert.equal(getStatusPostsToday(settings, now), 4);
  assert.equal(canPublishStatusToday(settings, now), true);

  const fifth = recordStatusPostForDay(settings, now);
  assert.equal(getStatusPostsToday(fifth, now), 5);
  assert.equal(canPublishStatusToday(fifth, now), false);
  assert.equal(recordStatusPostForDay(fifth, now), null);
});

test('new Kampala day starts a fresh count and malformed keys are discarded', () => {
  const now = new Date('2027-01-01T00:30:00+03:00');
  const next = recordStatusPostForDay({
    statusPostsByDate: {
      '2026-12-31': 2,
      'not-a-date': 99
    }
  }, now);
  assert.equal(getKampalaDateKey(now), '2027-01-01');
  assert.equal(getStatusPostsToday(next, now), 1);
  assert.equal(Object.hasOwn(next.statusPostsByDate, 'not-a-date'), false);
});

import { getStatusCalendarContext } from './status-calendar.js';

test('calendar context includes Uganda and international observances on their Kampala dates', () => {
  assert.deepEqual(getStatusCalendarContext('2027-01-01').observances.map((item) => item.name), ["New Year's Day"]);
  assert.deepEqual(getStatusCalendarContext('2027-10-09').observances.map((item) => item.name), ['Uganda Independence Day']);
  assert.deepEqual(getStatusCalendarContext('2027-03-08').observances.map((item) => item.name), ["International Women's Day"]);
});

test('calendar context is empty on ordinary dates and rejects malformed dates', () => {
  assert.deepEqual(getStatusCalendarContext('2027-02-14').observances, []);
  assert.throws(() => getStatusCalendarContext('not-a-date'), /valid YYYY-MM-DD/);
});

test('2027 Uganda calendar includes national remembrance and treats lunar dates as tentative', () => {
  assert.deepEqual(getStatusCalendarContext('2027-02-16').observances.map((item) => item.name), ['Archbishop Janani Luwum Day']);
  const eid = getStatusCalendarContext('2027-03-10').observances.find((item) => item.name === 'Eid al-Fitr');
  assert.equal(eid.tentative, true);
  assert.match(eid.context, /Do not publish an Eid greeting unless this date has been officially confirmed/);
  assert.deepEqual(getStatusCalendarContext('2027-03-26').observances.map((item) => item.name), ['Good Friday']);
});


test('owner birthday is a private annual Status occasion alongside Africa Day', () => {
  const context = getStatusCalendarContext('2027-05-25', '05-25');
  assert.deepEqual(context.observances.map((item) => item.name), ['Africa Day', "Owner's birthday"]);
  const birthday = context.observances.find((item) => item.ownerOnly);
  assert.equal(birthday.scope, 'Owner birthday');
  assert.match(birthday.context, /birthday Status/);
  assert.deepEqual(getStatusCalendarContext('2027-05-24', '05-25').observances, []);
});


test('Status image captions may be omitted or kept short and conversational', () => {
  assert.deepEqual(parseAutonomyDecision(JSON.stringify({
    action: 'status_image', text: '', prompt: 'A candid garden portrait in warm light'
  })), {
    action: 'status_image', text: '', prompt: 'A candid garden portrait in warm light'
  });
  assert.equal(parseAutonomyDecision(JSON.stringify({
    action: 'status_image', text: 'A little sunshine ☀️', prompt: 'A candid garden portrait in warm light'
  })).text, 'A little sunshine ☀️');
  assert.equal(parseAutonomyDecision(JSON.stringify({
    action: 'status_image', text: 'x'.repeat(161), prompt: 'A candid garden portrait in warm light'
  })).text.length, 160);
});

test('every published Status privately mentions the creator and includes the mention target in the send list', () => {
  const options = buildStatusSendOptions({
    audience: ['friend@lid'],
    ownerMentionJid: 'owner@lid'
  });
  assert.deepEqual(options.statusJidList, ['friend@lid', 'owner@lid']);
  assert.deepEqual(options.statusMentions, ['owner@lid']);
});

test('Status audience remains unchanged when no creator identity is available', () => {
  assert.deepEqual(buildStatusSendOptions({ audience: ['friend@lid'] }), {
    statusJidList: ['friend@lid']
  });
});

test('plain-text Status decisions are rejected by the autonomy parser', () => {
  assert.equal(parseAutonomyDecision(JSON.stringify({
    action: 'status_text',
    text: 'Happy New Year! Here is to a clean slate.'
  })), null);
});

test('Status publisher content requires real image bytes and a supported image MIME type', () => {
  assert.throws(() => buildStatusImageContent({ text: 'text-only status' }), /image is missing or empty/);
  assert.throws(() => buildStatusImageContent({ image: Buffer.from('not an image'), mimetype: 'image/png' }), /bytes do not match/);
  assert.throws(() => buildStatusImageContent({ image: Buffer.alloc(0), mimetype: 'image/png' }), /image is missing or empty/);
});

test('Status image caption stays separate from the actual image payload', () => {
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const content = buildStatusImageContent({
    image,
    mimetype: 'image/png',
    caption: 'Happy New Year!'
  });
  assert.equal(content.image, image);
  assert.equal(content.mimetype, 'image/png');
  assert.equal(content.caption, 'Happy New Year!');
  assert.equal(Object.hasOwn(content, 'text'), false);
});

test('photo-only Status can be published without a caption', () => {
  const content = buildStatusImageContent({
    image: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimetype: 'image/jpeg',
    caption: ''
  });
  assert.equal(content.caption, undefined);
  assert.equal(content.image.length, 4);
});
