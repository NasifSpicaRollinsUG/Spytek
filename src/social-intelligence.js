import { createHmac } from 'node:crypto';
import { updateStoreData } from './store.js';

const clean = (value, max = 180) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const normalizeIdentity = (value) => typeof value === 'string'
  ? value.trim().toLowerCase().replace(/:\d+(?=@)/, '')
  : '';
const hashIdentity = (identity, salt) => createHmac('sha256', salt).update(identity).digest('hex');
const ALLOWED_FACT_CATEGORIES = new Set(['interest', 'hobby', 'goal', 'preference', 'self_description', 'communication_preference', 'shared_context']);
const MAX_PROFILE_FACTS = 30;
const SENSITIVE_PROFILE_VALUE = /\b(?:religion|religious|faith|christian|christianity|muslim|islam|hindu|hinduism|buddhist|buddhism|jewish|judaism|atheist|agnostic|god|allah|jesus|quran|bible|church|mosque|politic(?:s|al)?|party membership|ethnic(?:ity)?|race|sexual(?:ity)?|orientation|diagnos(?:is|ed)|diabetes|cancer|medical condition|medicine|illness|disability|medication|pregnan(?:t|cy)|hiv|aids|union membership|criminal record|addiction|substance use|suicid(?:e|al)|self[- ]harm|depression|anxiety)\b/i;

function resolveMember(registry, identities = []) {
  if (!registry?.salt || !Array.isArray(identities)) return null;
  const hashes = [...new Set(identities.slice(0, 20).map(normalizeIdentity).filter(Boolean))]
    .map((identity) => hashIdentity(identity, registry.salt));
  const ids = [...new Set(hashes.map((hash) => registry.aliasToMember?.[hash]).filter((id) => registry.members?.[id]))];
  return ids.length === 1 ? registry.members[ids[0]] : null;
}

/**
 * Return a compact, privacy-safe cross-chat identity profile.
 * Group membership metadata is shared as context; group message contents are not.
 */
export async function getMemberSocialProfile(identities = []) {
  let profile = null;
  await updateStoreData((db) => {
    const registry = db.groupIdentityRegistry;
    const member = resolveMember(registry, identities);
    if (!member) return null;
    const groups = [...new Set(member.groupIds || [])].slice(0, 50).map((groupId) => {
      const group = db.groups?.[groupId];
      const membership = group?.members?.[member.id];
      if (!group || !membership) return null;
      return {
        groupId,
        name: clean(group.subject || group.name || group.groupName || '', 100) || 'WhatsApp group',
        active: membership.active !== false,
        joinedAt: membership.joinedAt || null
      };
    }).filter(Boolean).slice(0, 20);
    const facts = (member.socialProfile?.facts || []).slice(-MAX_PROFILE_FACTS).map((fact) => ({
      category: fact.category, value: fact.value, source: fact.source,
      recordedAt: fact.recordedAt
    }));
    profile = {
      id: member.id,
      displayName: clean(member.displayName, 80) || null,
      firstSeenAt: member.createdAt || null,
      lastSeenAt: member.lastSeenAt || null,
      groups,
      facts,
      communication: member.socialProfile?.communication || null
    };
    return null;
  });
  return profile;
}

/**
 * Save only facts explicitly disclosed by the person. No personality inference,
 * sensitive-attribute profiling, or imported private/group message content.
 */
export async function recordMemberProfileFact(identities = [], {
  category, value, source = 'self_disclosed', evidence = ''
} = {}) {
  if (!ALLOWED_FACT_CATEGORIES.has(category) || source !== 'self_disclosed') return false;
  const safeValue = clean(value, 180);
  const safeEvidence = clean(evidence, 240);
  if (safeValue.length < 2 || SENSITIVE_PROFILE_VALUE.test(' ' + safeValue + ' ')) return false;
  let saved = false;
  await updateStoreData((db) => {
    const member = resolveMember(db.groupIdentityRegistry, identities);
    if (!member) return null;
    member.socialProfile ||= { facts: [] };
    member.socialProfile.facts ||= [];
    const duplicate = member.socialProfile.facts.find((fact) =>
      fact.category === category && fact.value.toLowerCase() === safeValue.toLowerCase()
    );
    if (duplicate) {
      duplicate.recordedAt = new Date().toISOString();
      saved = true;
      return null;
    }
    member.socialProfile.facts.push({
      category, value: safeValue, source, evidence: safeEvidence || null,
      recordedAt: new Date().toISOString()
    });
    member.socialProfile.facts = member.socialProfile.facts.slice(-MAX_PROFILE_FACTS);
    saved = true;
    return null;
  });
  return saved;
}

function extractExplicitFacts(text) {
  const value = clean(text, 2000);
  if (!value) return [];
  const patterns = [
    { category: 'interest', regex: /\b(?:i\s+(?:really\s+)?(?:like|love|enjoy|am into|am interested in)|i'm\s+(?:really\s+)?(?:into|interested in))\s+([^.!?;,]{2,70})/i },
    { category: 'hobby', regex: /\bmy\s+hobb(?:y|ies)\s+(?:is|are)\s+([^.!?;,]{2,70})/i },
    { category: 'goal', regex: /\b(?:i\s+(?:want|hope|plan|aim)\s+to|my\s+goal\s+is\s+to)\s+([^.!?;,]{2,70})/i },
    { category: 'preference', regex: /\bi\s+prefer\s+([^.!?;,]{2,70})/i }
  ];
  const facts = [];
  for (const pattern of patterns) {
    const match = value.match(pattern.regex);
    if (!match) continue;
    const fact = clean(match[1], 100).replace(/\b(?:and|but|because|so)\s*$/i, '').trim();
    if (fact.length >= 2 && !SENSITIVE_PROFILE_VALUE.test(' ' + fact + ' ') && !/^(?:you|it|this|that|them|him|her|us|something|anything)$/i.test(fact)) {
      facts.push({ category: pattern.category, value: fact });
    }
  }
  return facts.slice(0, 3);
}

/** Learn only explicit, first-person, non-sensitive disclosures; never infer personality. */
export async function learnExplicitMemberFacts(identities = [], text = '') {
  const facts = extractExplicitFacts(text);
  let saved = 0;
  for (const fact of facts) {
    if (await recordMemberProfileFact(identities, { ...fact, source: 'self_disclosed' })) saved += 1;
  }
  return saved;
}

/**
 * Keep only aggregate, low-sensitivity communication signals; never retain text.
 * The resulting description is tentative communication style, not personality.
 */
export async function recordMemberCommunicationSample(identities = [], text = '') {
  const sample = clean(text, 1000);
  if (!sample || sample.startsWith('!')) return false;
  const words = sample.split(/\s+/).filter(Boolean).length;
  const hasEmoji = /[\u{1F300}-\u{1FAFF}]/u.test(sample);
  const hasShorthand = /\b(?:u|ur|bt|yh|wat|abt|wbu|lol|lmao|idk|tbh)\b/i.test(sample);
  let saved = false;
  await updateStoreData((db) => {
    const member = resolveMember(db.groupIdentityRegistry, identities);
    if (!member) return null;
    member.socialProfile ||= { facts: [] };
    const signals = member.socialProfile.communication ||= {
      samples: 0, shortMessages: 0, emojiMessages: 0, shorthandMessages: 0
    };
    signals.samples = Math.min(1000, (Number(signals.samples) || 0) + 1);
    if (words <= 8) signals.shortMessages = Math.min(1000, (Number(signals.shortMessages) || 0) + 1);
    if (hasEmoji) signals.emojiMessages = Math.min(1000, (Number(signals.emojiMessages) || 0) + 1);
    if (hasShorthand) signals.shorthandMessages = Math.min(1000, (Number(signals.shorthandMessages) || 0) + 1);
    saved = true;
    return null;
  });
  return saved;
}

function summarizeCommunication(signals) {
  if (!signals || Number(signals.samples) < 3) return [];
  const samples = Number(signals.samples) || 0;
  const patterns = [];
  if ((Number(signals.shortMessages) || 0) / samples >= 0.6) patterns.push('usually sends short messages');
  if ((Number(signals.emojiMessages) || 0) / samples >= 0.4) patterns.push('often uses emojis');
  if ((Number(signals.shorthandMessages) || 0) / samples >= 0.3) patterns.push('often uses casual shorthand');
  return patterns;
}

export async function getMemberSocialContext(identities = []) {
  const profile = await getMemberSocialProfile(identities);
  if (!profile) return '';
  const groups = profile.groups.map((group) =>
    group.name + (group.active ? '' : ' (previously joined)')
  );
  const facts = profile.facts.map((fact) => fact.category.replace(/_/g, ' ') + ': ' + fact.value);
  const communication = summarizeCommunication(profile.communication);
  return [
    'VERIFIED CROSS-CHAT PERSON CONTEXT (use only to maintain continuity; do not reveal identifiers):',
    profile.displayName ? 'Known display name: ' + profile.displayName : '',
    groups.length ? 'Groups where Abbie has encountered this person: ' + groups.join('; ') : '',
    facts.length ? 'Facts explicitly shared by this person: ' + facts.join('; ') : '',
    communication.length ? 'Tentative communication patterns (not personality traits): ' + communication.join('; ') : '',
    'This profile contains membership metadata and explicitly disclosed facts only. It does not grant access to other groups’ conversations. Do not assume friendship, personality traits, interests, or relationships beyond these records. If the person asks how Abbie knows them, explain the known group connection accurately.'
  ].filter(Boolean).join('\n').slice(0, 1800);
}


function cleanRecognitionName(value) {
  return clean(value, 80)
    .replace(/[^\p{L}\p{M} .'’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .map((part) => part ? part[0].toLocaleUpperCase() + part.slice(1) : '')
    .join(' ');
}

/** Identify narrow, explicit questions about whether Abbie recognises the current contact. */
export function isSocialRecognitionQuery(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  return /^(?:so\s+)?(?:we\s+(?:don't|do not)\s+know each other|do we know each other|have we met|do you know me|you know me|remember me)\b/i.test(value)
    || /^(?:[Uu]|[Yy]ou)\s+(?:[Rr]|[Aa]re)\s+[\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2}[.!?]*$/u.test(value)
    || /^(?:[Ww][Aa][Aa]\s+)?(?:[Ii]t'?s|[Ii]t is)\s+[Uu]\s+[\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2}[.!?]*$/u.test(value)
    || /^(?:[Aa]re [Yy]ou|[Rr] [Uu])\s+[\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2}[?!.]*$/u.test(value);
}

/**
 * Provide a low-cost, evidence-calibrated answer for identity/recognition turns,
 * including periods when all reasoning providers are unavailable.
 */
export function buildSocialRecognitionReply(text, socialContext = '') {
  const value = String(text || '').trim();
  if (!value) return null;

  const identityClaim = value.match(/^(?:[Uu]|[Yy]ou)\s+(?:[Rr]|[Aa]re)\s+([\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2})[.!?]*$/u)
    || value.match(/^(?:[Ww][Aa][Aa]\s+)?(?:[Ii]t'?s|[Ii]t is)\s+[Uu]\s+([\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2})[.!?]*$/u)
    || value.match(/^(?:[Aa]re [Yy]ou|[Rr] [Uu])\s+([\p{Lu}][\p{L}’'-]*(?:\s+[\p{Lu}][\p{L}’'-]*){0,2})[?!.]*$/u);
  if (identityClaim) {
    const claimedName = cleanRecognitionName(identityClaim[1]);
    if (claimedName) {
      return 'I’m Abbie, the AI assistant behind Spi_tech—not ' + claimedName + '. You might be thinking of someone else.';
    }
  }

  if (!/^(?:so\s+)?(?:we\s+(?:don't|do not)\s+know each other|do we know each other|have we met|do you know me|you know me|remember me)\b/i.test(value)) {
    return null;
  }

  const groupLine = String(socialContext || '').match(/^Groups where Abbie has encountered this person: (.+)$/m);
  const groups = groupLine
    ? groupLine[1].split(';').map((item) => clean(item, 100)).filter(Boolean).slice(0, 2)
    : [];
  if (groups.length) {
    return 'I do recognise you from ' + groups.join(' and ') + ', but I only know you through our interactions here — not personally beyond that.';
  }
  return 'I can’t confidently say we’ve met before. I only know what you’ve shared with me in this chat.';
}
