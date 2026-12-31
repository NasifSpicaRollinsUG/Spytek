import { getMineAppreciationHistory, claimMineAppreciation, markMineAppreciationDelivered, recordMineMonitoringEvent } from './store.js';

import { createHash, randomInt } from 'node:crypto';

export const MINE_APPRECIATION_SLOTS = Object.freeze([
  { id: 'morning', startHour: 6, endHour: 10, startMinute: 15, endMinute: 45 },
  { id: 'after_lunch', startHour: 13, endHour: 15, startMinute: 10, endMinute: 50 },
  { id: 'night', startHour: 19, endHour: 21, startMinute: 10, endMinute: 50 },
  { id: 'later_night', startHour: 22, endHour: 23, startMinute: 10, endMinute: 45 }
]);
export const MINE_APPRECIATION_QUIET_GAP_MS = 90 * 60 * 1000;
export const MINE_DEFAULT_MOOD = 'neutral';

function kampalaDateKey(value) {
  const parts = kampalaParts(new Date(value));
  return [parts.year, String(parts.month).padStart(2, '0'), String(parts.day).padStart(2, '0')].join('-');
}

function kampalaParts(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));
}

function slotForTime(now) {
  const { hour } = kampalaParts(now);
  return MINE_APPRECIATION_SLOTS.find((slot) => hour >= slot.startHour && hour <= slot.endHour) || null;
}

function slotTargetMinute(dateKey, slot) {
  const digest = createHash('sha256').update(dateKey + ':' + slot.id).digest();
  return slot.startMinute + (digest.readUInt16BE(0) % (slot.endMinute - slot.startMinute + 1));
}

export function isMineAppreciationDue({
  activatedAt, lastActivityAt, history = [], now = new Date()
} = {}) {
  if (!activatedAt || !Number.isFinite(new Date(activatedAt).getTime())) return false;
  const currentTime = new Date(now).getTime();
  if (!Number.isFinite(currentTime)) return false;
  const activityTime = lastActivityAt ? new Date(lastActivityAt).getTime() : new Date(activatedAt).getTime();
  if (!Number.isFinite(activityTime) || currentTime - activityTime < MINE_APPRECIATION_QUIET_GAP_MS) return false;

  const parts = kampalaParts(new Date(currentTime));
  const slot = slotForTime(new Date(currentTime));
  if (!slot) return false;
  const dateKey = [parts.year, String(parts.month).padStart(2, '0'), String(parts.day).padStart(2, '0')].join('-');
  const todaySlotHistory = history.filter((entry) => {
    const timestamp = entry.deliveredAt || entry.claimedAt;
    if (!timestamp) return false;
    const previous = kampalaParts(new Date(timestamp));
    const previousDate = [previous.year, String(previous.month).padStart(2, '0'), String(previous.day).padStart(2, '0')].join('-');
    return previousDate === dateKey && entry.slot === slot.id;
  });
  if (todaySlotHistory.length) return false;
  const minute = parts.minute;
  return minute >= slotTargetMinute(dateKey, slot);
}


export function normalizeAppreciationMessage(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function appreciationFingerprint(value) {
  const normalized = normalizeAppreciationMessage(value);
  return normalized ? createHash('sha256').update(normalized).digest('hex') : '';
}

function tokens(value) {
  return new Set(normalizeAppreciationMessage(value).split(' ').filter((word) => word.length > 1));
}

function similarity(first, second) {
  const a = tokens(first);
  const b = tokens(second);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const word of a) if (b.has(word)) overlap += 1;
  return overlap / (a.size + b.size - overlap);
}

export function isAppreciationTooSimilar(candidate, history = [], threshold = 0.72) {
  const normalized = normalizeAppreciationMessage(candidate);
  if (!normalized) return true;
  const fingerprint = appreciationFingerprint(candidate);
  return history.some((entry) => {
    const previous = typeof entry === 'string' ? entry : entry?.text;
    if (!previous) return false;
    return appreciationFingerprint(previous) === fingerprint
      || similarity(candidate, previous) >= threshold;
  });
}

/**
 * Claim a unique message durably before attempting WhatsApp delivery.
 * A claimed message is never retried: if the connection fails after WhatsApp
 * may have accepted it, skipping is safer than accidentally sending it twice.
 */
export async function sendMineAppreciationOnce(sock, jid, {
  getHistory = getMineAppreciationHistory,
  claim = claimMineAppreciation,
  markDelivered = markMineAppreciationDelivered,
  recordEvent = recordMineMonitoringEvent,
  now = new Date(),
  slot = 'scheduled',
  generateMessage
} = {}) {
  if (!sock || typeof sock.sendMessage !== 'function' || !jid) {
    return { sent: false, reason: 'invalid_destination' };
  }
  const history = await getHistory();
  if (typeof generateMessage !== 'function') return { sent: false, reason: 'reasoning_unavailable' };
  const generated = await generateMessage();
  const candidate = typeof generated === 'string' ? generated.trim() : '';
  if (!candidate) return { sent: false, reason: 'no_contextual_message' };
  if (candidate.length > 600) return { sent: false, reason: 'invalid_generated_message' };
  if (isAppreciationTooSimilar(candidate, history)) return { sent: false, reason: 'too_similar' };

  const reservation = await claim(candidate, now, slot);
  if (!reservation?.claimed) return { sent: false, reason: reservation?.reason || 'not_claimed' };
  await recordEvent('appreciation_claimed');

  try {
    await sock.sendMessage(jid, { text: candidate });
  } catch (error) {
    // Keep the durable claim. Do not retry an outcome that may be ambiguous.
    await recordEvent('appreciation_delivery_uncertain', { outcome: 'uncertain' });
    return { sent: false, reason: 'delivery_uncertain', error };
  }

  await markDelivered(reservation.entry.id, now);
  await recordEvent('appreciation_delivered');
  return { sent: true, messageId: reservation.entry.id };
}
