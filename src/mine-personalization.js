const MAX_PREFERENCES = 40;
const MAX_PROFILE_PREFERENCES = 32;
const SENSITIVE_PREFERENCE = /\b(passwords?|passcodes?|api.?key|access token|secret|credential|medical|diagnos(?:is|ed)|mental health|religion|religious|politic(?:al|s)?|sexual|bank account|credit card|financial|salary|income|debt|immigration status|legal status|ethnicity|race|disability|union membership)\b/i;
const CONTACT_PREFERENCE = /\b\+?\d[\d\s().-]{7,}\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

export function parseMineNameChange(input) {
  const value = String(input || '').trim();
  const match = value.match(/^(?:from today(?: onwards)?[,]?\s*)?(?:please\s+)?(?:let\s+your\s+name\s+be|change\s+your\s+name\s+to|your\s+name\s+is|call\s+yourself)\s+(.+?)\s*[.!?]*$/i);
  if (!match) return null;
  const name = match[1].trim().replace(/^["']|["']$/g, '').trim();
  if (!name || name.length > 40 || !/^[\p{L}\p{M}\p{N} _'-]+$/u.test(name)) return null;
  return name;
}

function inferPreferenceCategory(value, boundary = false) {
  if (boundary || /\b(space|privacy|pressure|disturb\w*|alone|personal time|boundar\w*)\b/i.test(value)) return 'boundaries';
  if (/\b(nicknames?|pet names?|call me|being called|sweetheart|babe|baby|darling|affection\w*|romantic\w*)\b/i.test(value)) return 'affection';
  if (/\b(songs?|music|singers?|artists?|playlists?)\b/i.test(value)) return 'music';
  if (/\b(listen\w*|advice|comfort\w*|support\w*|reassur\w*|encourag\w*|when (?:i'm|i am) (?:sad|upset|stressed))\b/i.test(value)) return 'support';
  if (/\b(text\w*|messages?|chats?|talk\w*|conversation\w*|calls?|repl(?:y|ies|ying)|voice notes?|short|long|often|frequent\w*)\b/i.test(value)) return 'communication';
  if (/\b(food|meals?|eat\w*|cook\w*|restaurants?|snacks?|drinks?)\b/i.test(value)) return 'food';
  if (/\b(games?|gaming|play\w*|sports?|danc\w*|travel\w*|photograph\w*|read\w*|books?|hobb\w*)\b/i.test(value)) return 'activities';
  if (/\b(movies?|films?|series|shows?|watch\w*|videos?)\b/i.test(value)) return 'entertainment';
  if (/\b(jokes?|humou?r|funn(?:y|ier|iest)|teas\w*|laugh\w*|comed(?:y|ies))\b/i.test(value)) return 'humour';
  return 'general';
}

export function extractMinePreference(input, now = new Date()) {
  const text = String(input || '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.!?]+$/g, '');
  if (!text || text.length < 5 || text.length > 240 || SENSITIVE_PREFERENCE.test(text)) return null;

  const patterns = [
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i\s+(?:prefer|like|love|enjoy) it when you\s+(.+)$/i, sentiment: 'positive' },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i feel (?:more )?(?:comfortable|supported|loved|safe|understood|happy)\s+when\s+(.+)$/i, sentiment: 'positive' },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i feel (?:uncomfortable|annoyed|pressured|ignored|rushed|overwhelmed|upset)\s+when\s+(.+)$/i, sentiment: 'negative', boundary: true },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i (?:appreciate|value) it when you\s+(.+)$/i, sentiment: 'positive' },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i\s+(?:do not enjoy|don't enjoy)\s+(.+)$/i, sentiment: 'negative' },

    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please\s+)?(?:please don't|please do not|please avoid|avoid|don't|do not|i don't want you to|i do not want you to)\s+(.+)$/i, sentiment: 'negative', boundary: true },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i\s+(?:really\s+)?(?:do not like|don't like|dislike|hate|can't stand|cannot stand)\s+(.+)$/i, sentiment: 'negative' },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?i\s+(?:really\s+)?(?:like|love|enjoy|prefer|am into)\s+(.+)$/i, sentiment: 'positive' },
    { regex: /^(?:(?:actually|to be clear|correction|i changed my mind)[,: ]+)?(?:please remember that\s+)?(?:my preference is(?: that)?|i would rather|i'd rather)\s+(.+)$/i, sentiment: 'positive' }
  ];
  const match = patterns.map((pattern) => ({ ...pattern, match: text.match(pattern.regex) })).find((item) => item.match);
  if (!match) return null;

  const correction = /^(?:actually|to be clear|correction|i changed my mind|i don't anymore|i do not anymore)\b/i.test(text)
    || /\banymore\b/i.test(text);
  const boundary = match.boundary === true;
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return {
    text: text.slice(0, 180),
    category: inferPreferenceCategory(match.match[1], boundary),
    sentiment: match.sentiment,
    evidence: 'explicit',
    confidence: 0.98,
    correction,
    updatedAt: Number.isFinite(timestamp) ? timestamp : Date.now()
  };
}

export function parseMineChatPreference(input) {
  return extractMinePreference(input)?.text || null;
}

export function normalizeMinePreferences(values = []) {
  const unique = [];
  for (const item of Array.isArray(values) ? values : []) {
    const value = String(item || '').trim().slice(0, 180);
    if (value && !SENSITIVE_PREFERENCE.test(value) && !CONTACT_PREFERENCE.test(value) && !unique.some((saved) => saved.toLowerCase() === value.toLowerCase())) unique.push(value);
  }
  return unique.slice(-MAX_PREFERENCES);
}

export function normalizeMinePreferenceProfile(values = []) {
  const unique = [];
  for (const item of Array.isArray(values) ? values : []) {
    const text = String(item?.text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    const category = String(item?.category || 'general').toLowerCase();
    const sentiment = String(item?.sentiment || '').toLowerCase();
    const evidence = String(item?.evidence || '').toLowerCase();
    const confidence = Number(item?.confidence);
    const updatedAt = Number(item?.updatedAt) || Date.now();
    if (!text || SENSITIVE_PREFERENCE.test(text) || CONTACT_PREFERENCE.test(text) || !/^[a-z_]{2,24}$/.test(category)
        || !['positive', 'negative'].includes(sentiment) || evidence !== 'explicit'
        || !Number.isFinite(confidence) || confidence < 0.9) continue;
    const normalized = { text, category, sentiment, evidence, confidence: Math.min(1, confidence), correction: item?.correction === true, updatedAt };
    if (!unique.some((saved) => saved.category === category && saved.sentiment === sentiment && saved.text.toLowerCase() === text.toLowerCase())) unique.push(normalized);
  }
  return unique.slice(-MAX_PROFILE_PREFERENCES);
}

export function mergeMinePreferenceProfile(previous = [], incoming = null) {
  const current = normalizeMinePreferenceProfile(previous);
  if (!incoming) return current;
  const next = normalizeMinePreferenceProfile([...current, incoming]);
  const accepted = next.find((item) => item.text.toLowerCase() === String(incoming.text || '').toLowerCase()
    && item.category === incoming.category && item.sentiment === incoming.sentiment);
  if (!accepted) return current;
  const withoutSuperseded = incoming.correction
    ? current.filter((item) => item.category !== accepted.category)
    : current;
  return normalizeMinePreferenceProfile([...withoutSuperseded, accepted]);
}

export function formatMinePreferenceContext(mineExperience = {}) {
  const lines = [];
  const profile = normalizeMinePreferenceProfile(mineExperience.preferenceProfile || []);
  for (const item of profile.slice(-MAX_PROFILE_PREFERENCES)) {
    const label = item.sentiment === 'negative' ? 'Explicitly dislikes/avoids' : 'Explicitly likes/prefers';
    lines.push(label + ' (' + item.category + '): ' + item.text);
  }

  const legacy = normalizeMinePreferences(mineExperience.chatPreferences || []);
  for (const item of legacy) {
    if (!lines.some((line) => line.toLowerCase().includes(item.toLowerCase()))) {
      lines.push('Previously shared preference (unclassified): ' + item);
    }
  }

  const pairing = mineExperience.pairing && typeof mineExperience.pairing === 'object' ? mineExperience.pairing : {};
  const answers = pairing.answers && typeof pairing.answers === 'object' && !Array.isArray(pairing.answers) ? pairing.answers : {};
  const topicLabels = {
    chatStyle: 'reply-length and emoji preference context',
    everydayLife: 'everyday-life context',
    interests: 'interests context',
    communicationStyle: 'communication-style context',
    supportStyle: 'support context',
    boundaries: 'boundary context',
    preferences: 'general preference context',
    humour: 'humour context',
    values: 'values context'
  };
  for (const [key, label] of Object.entries(topicLabels)) {
    const answer = String(answers[key] || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (answer && answer.toLowerCase() !== 'skipped' && !SENSITIVE_PREFERENCE.test(answer) && !CONTACT_PREFERENCE.test(answer)) {
      lines.push('Shared ' + label + ' (not automatically a lasting preference): ' + answer);
    }
  }
  return [...new Set(lines)].slice(-40).map((line) => line.slice(0, 240));
}


/** Emoji use is opt-in. A bare yes/no is interpreted only during chat-style pairing. */
export function parseMineEmojiPreference(input, { pairingAnswer = false } = {}) {
  const value = String(input || '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  if (!value) return null;
  if (/\b(no emojis?|without emojis?|don't (?:use|like|want) emojis?|do not (?:use|like|want) emojis?|stop using emojis?|emoji(?:s)? off|keep emojis? off|i dislike emojis?|i hate emojis?|not a fan of emojis?)\b/i.test(value)) return 'off';
  if (/\b(i (?:do )?like emojis?|i (?:want|would like|love|enjoy) emojis?|use emojis?|emojis? (?:are )?(?:fine|okay|ok|welcome)|emoji(?:s)? on|you can use emojis?|feel free to use emojis?)\b/i.test(value)) return 'on';
  if (pairingAnswer) {
    if (/^(?:no|nope|nah)(?:[,!.]|\s|$)/i.test(value) || /^(?:not really|rather not|keep it simple|keep them off|without them)[.!\s]*$/i.test(value)) return 'off';
    if (/^(?:yes|yeah|yep|sure|of course|please|i do|i would|that is fine|that's fine|okay|ok)[.!\s]*$/i.test(value)) return 'on';
  }
  return null;
}

/** Last-mile style enforcement independent of model compliance. */
export function normalizeMineReply(reply, { emojiPreference = 'off', incomingText = '' } = {}) {
  let value = String(reply || '').trim();
  if (emojiPreference !== 'on') {
    value = value.replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/[\uFE0E\uFE0F\u200D]/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,!.?])/g, '$1')
      .trim();
  }
  // Remove canned greeting/pet-name openings on every turn, including when
  // the user greets first. The response should answer, not echo a greeting.
  value = value.replace(/^(?:(?:hey|hi|hello)(?:\s+there)?[,!?.:]?\s*(?:(?:babe|sweetheart|love|lovie|honey)[,!?.:]?\s*)?)+/i, '').trim();
  return value;
}
