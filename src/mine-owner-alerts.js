const SIGNALS = Object.freeze([
  { type: 'misses_you', title: 'Mine: she misses you', body: 'She said she is missing you or thinking about you.' },
  { type: 'wants_to_see_you', title: 'Mine: she wants to see you', body: 'She said she would like to see or meet you.' },
  { type: 'wants_to_talk', title: 'Mine: she wants to talk', body: 'She said she would like to talk, call, or hear your voice.' }
]);

const PATTERNS = Object.freeze([
  { type: 'misses_you', pattern: /\b(?:i\s+(?:really|so|terribly|badly)\s+miss(?:ing)?\s+(?:you|him|spica)|i['’]?m\s+(?:really\s+)?missing\s+(?:you|him|spica))\b/i },
  { type: 'misses_you', pattern: /\b(?:i\s+)?(?:miss(?:ing)?\s+(?:you|him|spica)|wish\s+(?:you|he|spica)\s+were\s+here|thinking\s+about\s+(?:you|him|spica)|been\s+thinking\s+of\s+(?:you|him|spica))\b/i },
  { type: 'wants_to_see_you', pattern: /\b(?:i\s+(?:(?:really|so)\s+)?(?:would\s+(?:(?:really|so)\s+)?(?:love|like)|want|wanna|wish|hope|need)\s+to\s+(?:see|meet)\s+(?:you|him|spica)|i\s+wish\s+i\s+could\s+see\s+(?:you|him|spica)|when\s+can\s+i\s+(?:see|meet)\s+(?:you|him|spica))\b/i },
  { type: 'wants_to_talk', pattern: /\b(?:i\s+(?:would\s+love|would\s+like|want|wanna|need|wish|hope)\s+to\s+(?:talk|speak|call)\s+(?:to\s+)?(?:you|him|spica)|i\s+want\s+to\s+hear\s+(?:your|his)\s+voice|can\s+(?:we|i)\s+(?:talk|speak|call)\s+(?:to\s+)?(?:you|him|spica)|please\s+(?:ask|tell)\s+(?:him|spica)\s+to\s+(?:call|talk|contact)\s+me)\b/i }
]);

export function classifyMineOwnerSignal(value) {
  const text = String(value || '').normalize('NFKC').replace(/[’]/g, "'").trim();
  if (!text) return null;
  for (const candidate of PATTERNS) {
    if (candidate.pattern.test(text)) return SIGNALS.find((signal) => signal.type === candidate.type) || null;
  }
  return null;
}
