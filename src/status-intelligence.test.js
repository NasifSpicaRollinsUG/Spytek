import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS_RETENTION_MS,
  createStatusRecord,
  formatRecentStatusUpdates,
  isWhatsAppStatusMessage
} from './status-intelligence.js';

const NOW = Date.parse('2026-12-31T12:00:00.000Z');

test('recognises personal Status updates without treating ordinary chats as statuses', () => {
  const status = { key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net', id: 'status-1' }, message: { conversation: 'Hello' }, messageTimestamp: Math.floor(NOW / 1000) };
  const chat = { key: { remoteJid: '123@s.whatsapp.net', id: 'chat-1' }, message: { conversation: 'Hello' }, messageTimestamp: Math.floor(NOW / 1000) };
  assert.equal(isWhatsAppStatusMessage(status), true);
  assert.equal(isWhatsAppStatusMessage(chat), false);
});

test('recognises group Status wrapper messages and extracts their caption', () => {
  const message = {
    key: { remoteJid: 'group@g.us', participant: '123@s.whatsapp.net', id: 'group-status-1' },
    message: { groupStatusMessageV2: { message: { imageMessage: { caption: 'Group update' } } } },
    messageTimestamp: Math.floor(NOW / 1000),
    pushName: 'Contact'
  };
  assert.equal(isWhatsAppStatusMessage(message), true);
  const record = createStatusRecord(message, NOW);
  assert.equal(record.kind, 'group');
  assert.equal(record.text, 'Group update');
  assert.equal(record.mediaType, 'image');
  assert.equal(record.messageKey.id, 'group-status-1');
  assert.equal(record.messageKey.remoteJid, 'group@g.us');
  assert.equal(Date.parse(record.expiresAt) - Date.parse(record.createdAt), STATUS_RETENTION_MS);
});

test('creates personal text Status records with a 24-hour expiry', () => {
  const message = {
    key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net', id: 'status-2' },
    message: { conversation: 'Good morning' },
    messageTimestamp: Math.floor(NOW / 1000),
    pushName: 'Contact'
  };
  const record = createStatusRecord(message, NOW);
  assert.equal(record.kind, 'personal');
  assert.equal(record.authorName, 'Contact');
  assert.equal(record.text, 'Good morning');
  assert.equal(record.mediaType, 'text');
});

test('ignores expired, future-dated, own and channel Status messages', () => {
  const expired = { key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net' }, message: { conversation: 'Old' }, messageTimestamp: Math.floor((NOW - STATUS_RETENTION_MS - 1000) / 1000) };
  const future = { key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net' }, message: { conversation: 'Future' }, messageTimestamp: Math.floor((NOW + 10 * 60 * 1000) / 1000) };
  const own = { key: { remoteJid: 'status@broadcast', participant: '123@s.whatsapp.net', fromMe: true }, message: { conversation: 'Mine' }, messageTimestamp: Math.floor(NOW / 1000) };
  const channel = { key: { remoteJid: 'channel@newsletter', participant: '123@s.whatsapp.net' }, statusKind: 'channel', message: { conversation: 'Channel' }, messageTimestamp: Math.floor(NOW / 1000) };
  assert.equal(createStatusRecord(expired, NOW), null);
  assert.equal(createStatusRecord(future, NOW), null);
  assert.equal(createStatusRecord(own, NOW), null);
  assert.equal(createStatusRecord(channel, NOW), null);
});

test('formats a readable owner-facing list without downloading media', () => {
  const output = formatRecentStatusUpdates([{ authorName: 'Contact', authorId: '123@s.whatsapp.net', kind: 'personal', mediaType: 'video', text: 'Trip' , createdAt: new Date(NOW).toISOString() }]);
  assert.match(output, /Contact — Personal Status · video/);
  assert.match(output, /Trip/);
  assert.match(output, /Media files are not downloaded/);
});
