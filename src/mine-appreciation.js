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

export function classifyMineMood(value) {
  const text = String(value || '').normalize('NFKC').toLocaleLowerCase('en');
  if (!text.trim()) return null;
  const matches = (terms) => terms.reduce((count, term) => count + (text.includes(term) ? 1 : 0), 0);
  const scores = [
    ['tired', matches(['tired', 'exhausted', 'sleepy', 'drained', 'worn out', 'need some sleep', 'long day'])],
    ['stressed', matches(['stressed', 'stressful', 'overwhelmed', 'under pressure', 'too much', 'worried', 'anxious', 'frustrated', 'exam', 'deadline'])],
    ['sad', matches(['sad', 'upset', 'crying', 'cried', 'lonely', 'hurt', 'heartbroken', 'disappointed', 'feeling low', 'down today'])],
    ['romantic', matches(['love you', 'my love', 'babe', 'baby', 'sweetheart', '😘', '😍', '🥰', '❤️'])],
    ['happy', matches(['happy', 'excited', 'great day', 'amazing', 'wonderful', 'so good', 'made me smile', '😊', '😂', '🥳'])]
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][1] > 0 ? scores[0][0] : null;
}

export function getMineMoodForNow(state = {}, now = new Date()) {
  if (!state.mood || !state.moodUpdatedAt) return MINE_DEFAULT_MOOD;
  const updated = new Date(state.moodUpdatedAt);
  if (!Number.isFinite(updated.getTime()) || kampalaDateKey(updated) !== kampalaDateKey(now)) return MINE_DEFAULT_MOOD;
  return ['happy', 'romantic', 'stressed', 'sad', 'tired'].includes(state.mood) ? state.mood : MINE_DEFAULT_MOOD;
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


const SAFE_INTERESTS = Object.freeze([
  { id: 'music', pattern: /\b(?:music|songs?|singing|concerts?|playlists?)\b/i, line: 'I hope you get a chance to enjoy some music you love today.' },
  { id: 'reading', pattern: /\b(?:reading|books?|novels?|stories)\b/i, line: 'I hope you get a little peaceful time with something lovely to read.' },
  { id: 'movies', pattern: /\b(?:movies?|films?|cinema|series|tv shows?)\b/i, line: 'I hope you get to unwind with something good to watch.' },
  { id: 'cooking', pattern: /\b(?:cooking|baking|recipes?|trying new food)\b/i, line: 'I hope you get to enjoy something delicious or have fun in the kitchen.' },
  { id: 'dance', pattern: /\b(?:dancing|dance)\b/i, line: 'I hope you get a little moment to dance and enjoy yourself.' },
  { id: 'art', pattern: /\b(?:drawing|painting|art|crafts|designing)\b/i, line: 'I hope you get a little time for something creative that you enjoy.' },
  { id: 'fashion', pattern: /\b(?:fashion|styling|makeup|beauty)\b/i, line: 'I hope you get a moment to enjoy your own style and feel lovely.' },
  { id: 'sports', pattern: /\b(?:football|soccer|basketball|volleyball|tennis|sports?)\b/i, line: 'I hope you get a chance to enjoy the sport you like.' },
  { id: 'fitness', pattern: /\b(?:walking|running|gym|workouts?|fitness|yoga)\b/i, line: 'I hope you get a little time to move in a way that feels good.' },
  { id: 'nature', pattern: /\b(?:nature|gardening|flowers|outdoors|beach|hiking)\b/i, line: 'I hope you get a little fresh air and a moment to enjoy the world around you.' },
  { id: 'travel', pattern: /\b(?:travelling|traveling|travel|exploring|adventures?)\b/i, line: 'I hope you have something new and lovely to look forward to exploring.' },
  { id: 'photography', pattern: /\b(?:photography|photographs?|taking pictures)\b/i, line: 'I hope you get a chance to capture a little moment you want to remember.' }
]);

/**
 * Extract only broad, non-sensitive interests explicitly self-reported by
 * the girlfriend in her live conversation. Test-persona, outgoing, and
 * ambiguous records are deliberately ignored; raw excerpts are never returned.
 */
export function extractMinePersonalizationTopics(messages = []) {
  const found = new Set();
  for (const message of messages) {
    if (message?.persona !== 'girlfriend' || message?.direction !== 'incoming') continue;
    const content = String(message.content || '').slice(0, 4000);
    for (const sentence of content.split(/[.!?\n]+/)) {
      if (!/\b(?:i\s+(?:(?:really|just|always)\s+)?(?:love|like|enjoy|adore)|i['’]?m\s+into|my\s+favo[u]?rite\s+(?:thing|hobby|sport|music|book|movie|activity)\s+is)\b/i.test(sentence)) continue;
      for (const interest of SAFE_INTERESTS) {
        if (interest.pattern.test(sentence)) found.add(interest.id);
      }
    }
  }
  return SAFE_INTERESTS.filter((interest) => found.has(interest.id)).map(({ id, line }) => ({ id, line }));
}

const OPENINGS = Object.freeze([
  'Hey you, I hope your day has been kind to you.',
  'Random little thought: I hope you have something to smile about today.',
  'Just sending a tiny bit of warmth your way.',
  'I hope you have been remembering to look after yourself.',
  'Hey lovie, I hope things are going okay on your side.',
  'No big reason for this message, just thought of you.',
  'I hope today is giving you at least a few soft moments.',
  'A little reminder from me: you deserve kindness on ordinary days too.'
]);

const APPRECIATION = Object.freeze([
  'I hope you are being gentle with yourself and not carrying everything at once.',
  'You deserve to feel cared for without having to ask for it.',
  'Please remember that your happiness matters, even in the little everyday things.',
  'I hope you get a moment to breathe and do something that makes you feel good.',
  'You do not have to have everything figured out today.',
  'I hope you know that being exactly yourself is more than enough.',
  'Whatever kind of day you are having, I hope it gets a little lighter.',
  'You deserve patience, peace, laughter, and people who treat you well.',
  'I hope something unexpectedly lovely happens for you today.',
  'Even on busy days, please make a little room for yourself.',
  'You are allowed to rest; you do not have to earn it.',
  'I hope you feel appreciated for the person you are, not just what you do.',
  'Your little wins count too, so do not overlook them.',
  'I hope you have been eating well, resting, and giving yourself a break.',
  'You deserve the same softness and care you give to the people around you.',
  'Whatever is on your mind, I hope you do not feel you have to carry it alone.'
]);

const MOOD_APPRECIATION = Object.freeze({
  neutral: [
    'I hope you get a little moment today that feels peaceful and completely yours.',
    'No pressure to do anything special; I just hope today treats you gently.',
    'I hope the small things around you give you a reason to smile.',
    'You deserve kindness and a little breathing room on an ordinary day.'
  ],
  happy: [
    'I hope that lovely energy stays with you and gives you even more reasons to smile.',
    'Keep enjoying those little happy moments; you deserve every bit of them.',
    'I hope something else makes you laugh before the day is over.'
  ],
  romantic: [
    'Sending a little extra affection your way, with no need to reply right now.',
    'I hope you feel cherished and appreciated in all the little ways that matter.',
    'Just leaving a soft thought and a little love here for you.'
  ],
  stressed: [
    'You do not have to figure everything out at once; one thing at a time is enough.',
    'I hope you can give yourself a small pause and take the pressure down a notch.',
    'You deserve patience with yourself, especially when everything feels like a lot.'
  ],
  sad: [
    'You do not have to pretend to be okay every second; be gentle with yourself.',
    'I hope something small brings you comfort, even if the day feels a little heavy.',
    'Take things at your own pace; you deserve care without having to explain everything.'
  ],
  tired: [
    'I hope you get a proper chance to rest and not push yourself too hard.',
    'Please take things gently today; you deserve a break as much as anyone.',
    'I hope the rest of your day feels lighter and gives you time to recharge.'
  ]
});

const CLOSINGS = Object.freeze([
  'Anyway, just wanted to leave a little smile with you ❤️',
  'Take it easy, okay? 🥰',
  'Be gentle with yourself, lovie.',
  'Hope the rest of your day feels a little sweeter.',
  'That is all, just sending you some love 😘',
  'Have a lovely day, sweetheart.'
]);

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
 * Build a complete appreciation message from authored content blocks.
 * This is ordinary application code, not an LLM prompt. The caller must
 * persist/claim the candidate before delivery and must never retry an
 * uncertain WhatsApp send with the same candidate.
 */
export function createAppreciationCandidate(history = [], { maxAttempts = 128, random = randomInt, slot = 'morning', mood = MINE_DEFAULT_MOOD, personalTouches = [] } = {}) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const opening = OPENINGS[random(OPENINGS.length)];
    const moodLines = MOOD_APPRECIATION[mood] || MOOD_APPRECIATION[MINE_DEFAULT_MOOD];
    const appreciation = moodLines[random(moodLines.length)];
    const closing = CLOSINGS[random(CLOSINGS.length)];
    const touch = Array.isArray(personalTouches) && personalTouches.length
      ? personalTouches[random(personalTouches.length)]?.line || ''
      : '';
    const timeOpening = ({ morning: 'Good morninggg ❤️', after_lunch: 'Hey you, hope lunch treated you well 🥰', night: 'Hey sweetheart, as the day slows down...', later_night: 'Before you settle in for the night...' })[slot] || opening;
    const text = `${timeOpening} ${appreciation}${touch ? ` ${touch}` : ''} ${closing}`;
    if (!isAppreciationTooSimilar(text, history)) return text;
  }
  return null;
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
  slot = 'morning',
  mood = MINE_DEFAULT_MOOD,
  personalTouches = []
} = {}) {
  if (!sock || typeof sock.sendMessage !== 'function' || !jid) {
    return { sent: false, reason: 'invalid_destination' };
  }
  const history = await getHistory();
  const candidate = createAppreciationCandidate(history, { slot, mood, personalTouches });
  if (!candidate) return { sent: false, reason: 'candidate_space_exhausted' };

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
