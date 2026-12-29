import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isMineAppreciationDue,
  MINE_APPRECIATION_SLOTS
} from '../src/mine-appreciation.js';

import { minePrivateInstructions } from '../src/mine-identity.js';

import {
  activateMineOnInbound,
  isMineCheckinDue,
  isMineContact,
  normalizeMinePhone,
  optInMine,
  optOutMine
} from '../src/mine-experience.js';

test('Mine normalizes the configured Uganda phone number and WhatsApp JIDs', () => {
  assert.equal(normalizeMinePhone('+256 745 754578'), '256745754578');
  assert.equal(normalizeMinePhone('2560745754578'), '256745754578');
  assert.equal(normalizeMinePhone('256745754578@s.whatsapp.net'), '256745754578');
  assert.equal(isMineContact({
    configuredNumber: '+256 745 754578',
    remoteJid: '256745754578@s.whatsapp.net'
  }), true);
});

test('Mine contact matching does not match a different number', () => {
  assert.equal(isMineContact({
    configuredNumber: '+256 745 754578',
    remoteJid: '256700000000@s.whatsapp.net'
  }), false);
});

test('first inbound message activates Mine and records the recipient identity', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');
  const state = activateMineOnInbound({}, {
    jid: '256745754578@s.whatsapp.net',
    aliases: ['+256745754578'],
    now
  });
  assert.equal(state.enabled, true);
  assert.equal(state.optedOut, false);
  assert.equal(state.activated, true);
  assert.equal(state.lastActivityAt, now.toISOString());
});

test('opt-out blocks automatic reactivation until an explicit opt-in', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');
  const paused = optOutMine({ enabled: true }, now);
  const inbound = activateMineOnInbound(paused, {
    jid: '256745754578@s.whatsapp.net',
    now: new Date('2026-12-14T12:00:00.000Z')
  });
  assert.equal(inbound.enabled, false);
  assert.equal(inbound.optedOut, true);
  assert.equal(inbound.activated, false);

  const resumed = optInMine(paused, new Date('2026-12-15T12:00:00.000Z'));
  assert.equal(resumed.enabled, true);
  assert.equal(resumed.optedOut, false);
});

test('Mine inactivity check-in requires three days and observes seven-day cooldown', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');
  assert.equal(isMineCheckinDue({
    lastActivityAt: '2026-12-10T11:59:59.000Z',
    now
  }), true);
  assert.equal(isMineCheckinDue({
    lastActivityAt: '2026-12-10T12:00:01.000Z',
    now
  }), false);
  assert.equal(isMineCheckinDue({
    lastActivityAt: '2026-12-01T12:00:00.000Z',
    lastCheckinAt: '2026-12-10T12:00:00.000Z',
    now
  }), false);
});

test('Mine caring notes use four distinct daily time windows', () => {
  assert.deepEqual(MINE_APPRECIATION_SLOTS.map((slot) => slot.id), ['morning', 'after_lunch', 'night', 'later_night']);
  const activatedAt = '2026-12-02T01:00:00+03:00';
  const lastActivityAt = '2026-12-13T00:00:00+03:00';
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T08:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T11:00:00+03:00'), history: [] }), false);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T14:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T20:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T22:55:00+03:00'), history: [] }), true);
  assert.equal(isMineAppreciationDue({ activatedAt, lastActivityAt, now: new Date('2026-12-13T08:55:00+03:00'), history: [{ slot: 'morning', status: 'delivered', deliveredAt: '2026-12-13T08:30:00+03:00' }] }), false);
});


test('Mine SG test mode treats the owner test speaker as the girlfriend without contaminating live context', () => {
  const prompt = minePrivateInstructions({ testMode: true });
  assert.match(prompt, /treat the current speaker as Spi_girl/);
  assert.match(prompt, /do not mention test mode or simulation in ordinary replies/);
  assert.match(prompt, /Never write these test messages into the live girlfriend's memory or conversation/);
  assert.doesNotMatch(prompt, /current speaker is Spica, not Spi_girl/);
});
