import { getBotSettings, updateBotSettings } from './store.js';

export const STATUS_RETENTION_MS = 24 * 60 * 60 * 1000;
export const MAX_STATUS_RECORDS = 100;
const MAX_STATUS_TEXT = 1600;
const MAX_STATUS_MUTES = 1000;
const MAX_STATUS_QUOTE_BYTES = 256 * 1024;

function createStatusQuoteSnapshot(key, content) {
  try {
    const snapshot = { key, message: content };
    const serialized = JSON.stringify(snapshot);
    if (!serialized || Buffer.byteLength(serialized, 'utf8') > MAX_STATUS_QUOTE_BYTES) return null;
    return JSON.parse(serialized);
  } catch {
    return null;
  }
}

function unwrapStatusContent(message = {}) {
  let content = message.message || {};
  for (let depth = 0; depth < 8; depth += 1) {
    const wrapped = content.groupStatusMessageV2?.message
      || content.ephemeralMessage?.message
      || content.viewOnceMessage?.message
      || content.viewOnceMessageV2?.message
      || content.viewOnceMessageV2Extension?.message
      || content.documentWithCaptionMessage?.message
      || content.deviceSentMessage?.message
      || content.editedMessage?.message;
    if (!wrapped) break;
    content = wrapped;
  }
  return content;
}

function containsGroupStatusWrapper(content = {}, depth = 0) {
  if (depth > 8 || !content || typeof content !== 'object') return false;
  if (content.groupStatusMessageV2) return true;
  const nested = content.ephemeralMessage?.message
    || content.viewOnceMessage?.message
    || content.viewOnceMessageV2?.message
    || content.viewOnceMessageV2Extension?.message
    || content.documentWithCaptionMessage?.message
    || content.deviceSentMessage?.message
    || content.editedMessage?.message;
  return nested ? containsGroupStatusWrapper(nested, depth + 1) : false;
}

function statusKind(message, content = unwrapStatusContent(message)) {
  if (message?.statusKind === 'channel') return null;
  if (message?.statusKind === 'group' || message?.isGroupStatus === true
    || containsGroupStatusWrapper(message?.message) || Boolean(content.groupStatusMessageV2)) {
    return 'group';
  }
  if (message?.statusKind === 'personal' || message?.key?.remoteJid === 'status@broadcast') {
    return 'personal';
  }
  return null;
}

export function isWhatsAppStatusMessage(message = {}) {
  if (!message || message.key?.fromMe) return false;
  return Boolean(statusKind(message));
}

function timestampMs(value, fallback) {
  const seconds = value && typeof value.toNumber === 'function' ? value.toNumber() : Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : fallback;
}

function extractStatusText(content = {}) {
  return String(
    content.conversation
    || content.extendedTextMessage?.text
    || content.imageMessage?.caption
    || content.videoMessage?.caption
    || content.documentMessage?.caption
    || content.audioMessage?.caption
    || ''
  ).trim().slice(0, MAX_STATUS_TEXT);
}

function extractStatusMediaType(content = {}) {
  for (const [field, type] of [
    ['imageMessage', 'image'],
    ['videoMessage', content.videoMessage?.gifPlayback ? 'gif' : 'video'],
    ['audioMessage', 'audio'],
    ['documentMessage', 'document'],
    ['stickerMessage', 'sticker']
  ]) {
    if (content[field]) return type;
  }
  return 'text';
}

function normalizeAuthor(value) {
  return String(value || '').trim().toLowerCase();
}

function getAuthorAliases(message) {
  return [
    message?.key?.participant,
    message?.key?.participantAlt,
    message?.key?.participantPn,
    message?.key?.senderPn,
    String(message?.key?.remoteJid || '').endsWith('@g.us') ? message.key.remoteJid : ''
  ].map(normalizeAuthor).filter(Boolean);
}

export function createStatusRecord(message = {}, now = Date.now()) {
  if (!isWhatsAppStatusMessage(message)) return null;
  const content = unwrapStatusContent(message);
  const kind = statusKind(message, content);
  if (!kind) return null;

  const createdAtMs = timestampMs(message.messageTimestamp, now);
  const expiresAtMs = createdAtMs + STATUS_RETENTION_MS;
  if (expiresAtMs <= now || createdAtMs > now + 5 * 60 * 1000) return null;

  const authorId = String(message.key?.participant || message.key?.participantPn || message.key?.senderPn || '').trim();
  if (!authorId) return null;

  const id = String(message.key?.id || [authorId, createdAtMs, kind].join(':'));
  const messageKey = {
    remoteJid: String(message.key?.remoteJid || ''),
    id: String(message.key?.id || ''),
    participant: String(message.key?.participant || ''),
    fromMe: Boolean(message.key?.fromMe)
  };
  for (const field of ['participantAlt', 'participantPn', 'senderPn']) {
    if (typeof message.key?.[field] === 'string' && message.key[field]) messageKey[field] = message.key[field];
  }

  return {
    id,
    kind,
    authorId,
    messageKey,
    quotedMessage: kind === 'personal' ? createStatusQuoteSnapshot(messageKey, content) : null,
    authorName: String(message.pushName || message.verifiedBizName || '').trim().slice(0, 100),
    text: extractStatusText(content),
    mediaType: extractStatusMediaType(content),
    createdAt: new Date(createdAtMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString()
  };
}

export async function saveStatusUpdate(message, now = Date.now()) {
  const record = createStatusRecord(message, now);
  if (!record) return false;
  const aliases = getAuthorAliases(message);
  const current = await getBotSettings();
  const muted = new Set((Array.isArray(current.statusIntelligenceMutedJids) ? current.statusIntelligenceMutedJids : []).map(normalizeAuthor));
  if (aliases.some((alias) => muted.has(alias)) || muted.has(normalizeAuthor(record.authorId))) return false;

  await updateBotSettings((settings) => {
    const existing = Array.isArray(settings.statusIntelligenceRecords) ? settings.statusIntelligenceRecords : [];
    const retained = existing.filter((item) => Date.parse(item?.expiresAt || '') > now);
    if (retained.some((item) => item?.id === record.id)) return settings;
    retained.push(record);
    return { ...settings, statusIntelligenceRecords: retained.slice(-MAX_STATUS_RECORDS) };
  });
  return true;
}

export async function updateStatusMute({ id, idAlt, muted } = {}) {
  const aliases = [id, idAlt].map(normalizeAuthor).filter(Boolean);
  if (!aliases.length) return false;
  await updateBotSettings((settings) => {
    const current = new Set((Array.isArray(settings.statusIntelligenceMutedJids) ? settings.statusIntelligenceMutedJids : []).map(normalizeAuthor).filter(Boolean));
    for (const alias of aliases) {
      if (muted) current.add(alias);
      else current.delete(alias);
    }
    return { ...settings, statusIntelligenceMutedJids: [...current].slice(-MAX_STATUS_MUTES) };
  });
  return true;
}

export async function purgeExpiredStatusUpdates(now = Date.now()) {
  const settings = await getBotSettings();
  const existing = Array.isArray(settings.statusIntelligenceRecords) ? settings.statusIntelligenceRecords : [];
  const retained = existing.filter((item) => Date.parse(item?.expiresAt || '') > now);
  const removed = existing.length - retained.length;
  if (!removed) return 0;
  await updateBotSettings((current) => ({
    ...current,
    statusIntelligenceRecords: (Array.isArray(current.statusIntelligenceRecords) ? current.statusIntelligenceRecords : [])
      .filter((item) => Date.parse(item?.expiresAt || '') > now)
  }));
  return removed;
}

export async function getRecentStatusUpdates({ now = Date.now(), limit = 20 } = {}) {
  await purgeExpiredStatusUpdates(now);
  const settings = await getBotSettings();
  const records = Array.isArray(settings.statusIntelligenceRecords) ? settings.statusIntelligenceRecords : [];
  return records
    .filter((item) => Date.parse(item?.expiresAt || '') > now)
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, Math.max(1, Math.min(50, Number(limit) || 20)));
}

export async function clearStatusUpdates() {
  await updateBotSettings((settings) => ({ ...settings, statusIntelligenceRecords: [] }));
  return true;
}

export function formatRecentStatusUpdates(records = []) {
  if (!records.length) {
    return 'No eligible WhatsApp Status updates have reached the linked account in the last 24 hours. WhatsApp audience and privacy settings still apply.';
  }
  const lines = ['Recent WhatsApp Status updates (up to 24 hours):'];
  const footer = [
    '',
    'Media files are not downloaded. Status content is kept separate from chats, Abbie/Mine memories and general learning.',
    'Use "!statuses clear" to clear this list.',
    'Use "!statuses interactions off" to pause automatic reactions and replies, or "!statuses interactions on" to resume.'
  ];
  for (const record of records) {
    const author = record.authorName || record.authorId || 'Unknown contact';
    const type = record.kind === 'group' ? 'Group Status' : 'Personal Status';
    const media = record.mediaType && record.mediaType !== 'text' ? ' · ' + record.mediaType : '';
    const block = ['', '• ' + author + ' — ' + type + media,
      '  ID: ' + String(record.id || '').slice(0, 80),
      record.text || (record.mediaType && record.mediaType !== 'text' ? '  Media was detected but not downloaded.' : '  Text content was not available.'),
      '  ' + new Date(record.createdAt).toISOString()];
    if ([...lines, ...block, ...footer].join('\n').length > 3500) {
      lines.push('', 'Further Status updates were omitted to keep this WhatsApp reply readable.');
      break;
    }
    lines.push(...block);
  }
  lines.push(...footer);
  return lines.join('\n');
}
