import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIVATE_INACTIVITY_MS,
  GROUP_INACTIVITY_MS,
  CHECKIN_COOLDOWN_MS,
  CHECKIN_PENDING_TTL_MS,
  CHECKIN_FREQUENCIES,
  parseNaturalCheckinsCommand,
  isCheckinPendingExpired,
  normalizeCheckinJid,
  isCheckinDue
} from '../src/checkins.js';

test('check-in thresholds are three days private and seven days per group', () => {
  assert.equal(PRIVATE_INACTIVITY_MS, 3 * 24 * 60 * 60 * 1000);
  assert.equal(GROUP_INACTIVITY_MS, 7 * 24 * 60 * 60 * 1000);
});

test('check-ins have a seven-day global cooldown', () => {
  assert.equal(CHECKIN_COOLDOWN_MS, 7 * 24 * 60 * 60 * 1000);
});

test('JID normalization removes device suffixes and ignores case', () => {
  assert.equal(normalizeCheckinJid('12345:7@S.WHATSAPP.NET'), '12345@s.whatsapp.net');
  assert.equal(normalizeCheckinJid('+256700123456'), '256700123456@s.whatsapp.net');
});

test('private check-in becomes due at exactly three days', () => {
  const now = new Date('2026-11-20T00:00:00.000Z');
  const lastActivityAt = new Date(now.getTime() - PRIVATE_INACTIVITY_MS).toISOString();
  assert.equal(isCheckinDue({ lastActivityAt, thresholdMs: PRIVATE_INACTIVITY_MS, now }), true);
});

test('group check-in is not due before seven full days', () => {
  const now = new Date('2026-11-20T00:00:00.000Z');
  const lastActivityAt = new Date(now.getTime() - GROUP_INACTIVITY_MS + 1).toISOString();
  assert.equal(isCheckinDue({ lastActivityAt, thresholdMs: GROUP_INACTIVITY_MS, now }), false);
});

test('a new activity or recent check-in prevents another message', () => {
  const now = new Date('2026-11-20T00:00:00.000Z');
  const lastActivityAt = new Date(now.getTime() - GROUP_INACTIVITY_MS).toISOString();
  assert.equal(isCheckinDue({ lastActivityAt, lastSentAt: now.toISOString(), thresholdMs: GROUP_INACTIVITY_MS, now }), false);
  assert.equal(isCheckinDue({ lastActivityAt, lastCheckinAt: now.toISOString(), thresholdMs: GROUP_INACTIVITY_MS, now }), false);
});


test('check-in cadence and unanswered-check-in expiry are bounded', () => {
  assert.equal(CHECKIN_FREQUENCIES.daily, 24 * 60 * 60 * 1000);
  assert.equal(CHECKIN_FREQUENCIES['twice-weekly'], 3.5 * 24 * 60 * 60 * 1000);
  assert.equal(CHECKIN_FREQUENCIES.weekly, 7 * 24 * 60 * 60 * 1000);
  assert.equal(CHECKIN_PENDING_TTL_MS, 7 * 24 * 60 * 60 * 1000);
  const now = new Date('2026-11-20T00:00:00.000Z');
  assert.equal(isCheckinPendingExpired({ sentAt: new Date(now.getTime() - CHECKIN_PENDING_TTL_MS + 1).toISOString() }, now), false);
  assert.equal(isCheckinPendingExpired({ sentAt: new Date(now.getTime() - CHECKIN_PENDING_TTL_MS).toISOString() }, now), true);
});

test('natural check-in preferences map to safe controller actions', () => {
  assert.equal(parseNaturalCheckinsCommand('Please check in every evening'), 'evening');
  assert.equal(parseNaturalCheckinsCommand('Check on me twice a week'), 'twice-weekly');
  assert.equal(parseNaturalCheckinsCommand('Only check in every day'), 'daily');
  assert.equal(parseNaturalCheckinsCommand('Pause my check-ins'), 'pause');
  assert.equal(parseNaturalCheckinsCommand('Please stop check-ins'), 'off');
  assert.equal(parseNaturalCheckinsCommand('Resume check-ins'), 'resume');
  assert.equal(parseNaturalCheckinsCommand('!checkins on'), 'on');
  assert.equal(parseNaturalCheckinsCommand('!checkins pause'), 'pause');
  assert.equal(parseNaturalCheckinsCommand('!checkins'), 'status');
  assert.equal(parseNaturalCheckinsCommand('I had a check-in with my friend'), '');
});

test('custom check-in frequency controls the cooldown', () => {
  const now = new Date('2026-11-20T00:00:00.000Z');
  const lastActivityAt = new Date(now.getTime() - PRIVATE_INACTIVITY_MS).toISOString();
  const lastCheckinAt = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(isCheckinDue({
    lastActivityAt, lastCheckinAt, thresholdMs: PRIVATE_INACTIVITY_MS,
    cooldownMs: CHECKIN_FREQUENCIES.daily, now
  }), true);
  assert.equal(isCheckinDue({
    lastActivityAt, lastCheckinAt, thresholdMs: PRIVATE_INACTIVITY_MS,
    cooldownMs: CHECKIN_FREQUENCIES.weekly, now
  }), false);
});
