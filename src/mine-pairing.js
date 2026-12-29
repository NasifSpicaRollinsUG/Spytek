const PAIRING_TOPICS = Object.freeze([
  { key: 'chatStyle', patterns: /\b(emoji|emojis|no emojis|without emojis|few emojis|short replies|short messages|brief replies|long replies|detailed replies|reply length|text length)\b/i,
    question: "Quick style check: do you like emojis, and should I keep my replies short?" },
  { key: 'everydayLife', patterns: /\b(day|daily|routine|morning|evening|work|school|busy|weekend)\b/i,
    question: "What part of your day do you enjoy most?" },
  { key: 'interests', patterns: /\b(hobby|music|movie|film|book|game|sport|dance|travel|food|art|reading|cooking|painting|photography)\b/i,
    question: "What have you been enjoying lately?" },
  { key: 'personality', patterns: /\b(shy|quiet|outgoing|introvert|extrovert|personality|mood|funny|serious|silly)\b/i,
    question: "How would your close friends describe you?" },
  { key: 'communicationStyle', patterns: /\b(talk|conversation|communicat|texting|chat|quiet|direct|playful|affectionate)\b/i,
    question: "What makes a conversation feel comfortable to you?" },
  { key: 'values', patterns: /\b(value|honest|loyal|respect|trust|important|believe|principle)\b/i,
    question: "What matters most to you in a close friendship?" },
  { key: 'supportStyle', patterns: /\b(stress|sad|upset|hard day|difficult|comfort|support|listen|advice|encourage)\b/i,
    question: "When you're upset, do you prefer comfort, advice, or space?" },
  { key: 'boundaries', patterns: /\b(boundar|privacy|space|pressure|uncomfortable|avoid|dislike|don't like|do not like)\b/i,
    question: "Is there anything you don't like people doing in a conversation?" },
  { key: 'relationships', patterns: /\b(friend|family|sister|brother|parent|partner|relationship|best friend|relatives)\b/i,
    question: "Who are the people closest to you?" },
  { key: 'aspirations', patterns: /\b(dream|goal|hope|future|plan|wish|ambition|want to become)\b/i,
    question: "What's one thing you'd love to achieve?" },
  { key: 'preferences', patterns: /\b(favourite|favorite|prefer|rather|dislike|hate|comfort|style)\b/i,
    question: "What little thing makes your day better?" },
  { key: 'humour', patterns: /\b(joke|laugh|funny|humour|humor|comedy|tease)\b/i,
    question: "What kind of jokes make you laugh?" },
  { key: 'background', patterns: /\b(grew up|childhood|hometown|where i am from|where i'm from|background)\b/i,
    question: "Where did you grow up?" }
]);

const SKIP_ANSWERS = new Set(['skip', 'pass', 'rather not say', 'prefer not to say', 'not now']);
const MAX_ANSWER_LENGTH = 300;
const NO_PROMPT_PATTERNS = /\b(urgent|emergency|help me now|panic|can't breathe|cannot breathe|unsafe|hurt myself|suicid|crisis)\b/i;
const SENSITIVE_PAIRING = /\b(password|passcode|api.?key|access token|secret|credential|medical|diagnos(?:is|ed)|mental health|religion|religious|politic(?:al|s)?|sexual|bank account|credit card|financial|salary|income|debt|immigration status|legal status|ethnicity|race|disability|union membership)\b/i;
const CONTACT_PAIRING = /\b\+?\d[\d\s().-]{7,}\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

function cleanAnswer(value) {
  const answer = String(value || '').replace(/\s+/g, ' ').trim();
  if (SENSITIVE_PAIRING.test(answer) || CONTACT_PAIRING.test(answer)) return '';
  return answer.slice(0, MAX_ANSWER_LENGTH);
}

function validDisplayName(value) {
  const name = cleanAnswer(value).replace(/^[“"']|[”"']$/g, '').trim();
  if (!name || name.length > 40 || !/^[\p{L}\p{M}\p{N} _'-]+$/u.test(name)) return '';
  return name;
}

function topicsMentioned(text) {
  const value = String(text || '');
  return PAIRING_TOPICS.filter((topic) => topic.patterns.test(value)).map((topic) => topic.key);
}

function nextNaturalQuestion(state) {
  const asked = new Set(Array.isArray(state.askedTopics) ? state.askedTopics : []);
  const covered = new Set(Array.isArray(state.coveredTopics) ? state.coveredTopics : []);
  const topic = PAIRING_TOPICS.find((item) => !asked.has(item.key) && !covered.has(item.key));
  if (!topic) return '';
  state.askedTopics = [...asked, topic.key];
  state.lastQuestionTopic = topic.key;
  return topic.question;
}

export function startMinePairing(now = new Date()) {
  return {
    status: 'in_progress',
    step: 1,
    turnCount: 0,
    lastPromptTurn: 0,
    askedTopics: ['chatStyle'],
    coveredTopics: [],
    lastQuestionTopic: 'chatStyle',
    answers: {},
    observations: [],
    startedAt: new Date(now).toISOString(),
    completedAt: null
  };
}

export function getMinePairingIntroduction() {
  return "I'd like to get your chat style right from the start. Do you like emojis, and should I keep my replies short?";
}

export function getMinePairingPrompt(state) {
  if (!state || state.status !== 'in_progress') return '';
  const topic = PAIRING_TOPICS.find((item) => item.key === state.lastQuestionTopic);
  return topic?.question || '';
}

export function advanceMinePairing(previous, input, now = new Date()) {
  const state = previous && typeof previous === 'object'
    ? { ...previous, answers: { ...(previous.answers || {}) }, askedTopics: [...(previous.askedTopics || [])], coveredTopics: [...(previous.coveredTopics || [])], observations: [...(previous.observations || [])] }
    : startMinePairing(now);
  const answer = cleanAnswer(input);
  state.turnCount = Number.isInteger(state.turnCount) ? state.turnCount + 1 : 1;

  if (!answer || SKIP_ANSWERS.has(answer.toLowerCase().replace(/[.!?]+$/g, ''))) {
    if (answer) {
      state.lastPromptTurn = state.turnCount;
      state.lastQuestionTopic = null;
    }
    return { state, reply: '', completed: false, preferences: [], displayName: null };
  }

  const foundTopics = topicsMentioned(answer);
  const isDirectQuestion = /\?\s*$/.test(answer) || /^(who|what|when|where|why|how|which|can you|could you|would you)\b/i.test(answer);
  const isUrgent = NO_PROMPT_PATTERNS.test(answer);
  // Only profile-relevant disclosures or an answer to Mine's immediately
  // preceding discovery prompt become pairing notes; ordinary questions and
  // unrelated chat remain ordinary conversation context.
  const answeredTopic = state.lastQuestionTopic;
  const answeredTopicCanBeLearned = true;
  const learnedTopicKeys = [...new Set([
    ...foundTopics,
    ...(answeredTopic && answeredTopicCanBeLearned && !isDirectQuestion && !isUrgent ? [answeredTopic] : []),
    ...(state.turnCount === 1 && answer.length >= 18 && !isDirectQuestion && !isUrgent ? ['firstImpression'] : [])
  ])];
  // A pairing prompt is consumed by the next substantive reply. Never keep
  // attributing unrelated future messages to the same question.
  if (answeredTopic) state.lastQuestionTopic = null;
  for (const topic of learnedTopicKeys) {
    if (!state.coveredTopics.includes(topic)) state.coveredTopics.push(topic);
    state.answers[topic] = cleanAnswer([state.answers[topic], answer].filter(Boolean).join(' | '));
  }
  if (learnedTopicKeys.length) {
    state.observations.push({ text: answer, at: new Date(now).toISOString(), topics: learnedTopicKeys });
    if (state.observations.length > 100) state.observations = state.observations.slice(-100);
  }

  // Do not tack a personal question onto a direct question, a short acknowledgement,
  // or a message that sounds urgent. The normal conversation always takes priority.
  if (isUrgent || isDirectQuestion) state.lastQuestionTopic = null;
  if (isUrgent || answer.length < 18 || isDirectQuestion) {
    return { state, reply: '', completed: false, preferences: [], displayName: null };
  }

  // Ask occasionally, not after every single message. Topics are tracked privately
  // so Mine can skip what she has already volunteered and follow the conversation.
  const lastPromptTurn = Number.isInteger(state.lastPromptTurn) ? state.lastPromptTurn : 0;
  if (state.turnCount - lastPromptTurn < 2) {
    return { state, reply: '', completed: false, preferences: [], displayName: null };
  }

  const question = nextNaturalQuestion(state);
  if (!question) {
    // Discovery remains open-ended. Ordinary conversation and explicit preference
    // updates continue to teach Mine even after this initial topic set is explored.
    state.lastPromptTurn = state.turnCount;
    return { state, reply: '', completed: false, preferences: [], displayName: null };
  }
  state.lastPromptTurn = state.turnCount;
  state.step = state.askedTopics.length;
  return { state, reply: question, completed: false, preferences: [], displayName: null };
}



/**
 * Owner-facing, read-only view of Mine's persisted girlfriend pairing data.
 * Deliberately excludes WhatsApp identifiers and unrelated account settings.
 */
export function formatMinePairingStorage(mineExperience = {}) {
  const pairing = mineExperience?.pairing && typeof mineExperience.pairing === 'object'
    ? mineExperience.pairing
    : null;
  const labels = {
    firstImpression: 'First things she shared',
    everydayLife: 'Everyday life and routines',
    interests: 'Interests and things she enjoys',
    personality: 'Personality',
    chatStyle: 'Reply length and emoji preferences',
    communicationStyle: 'Communication style',
    values: 'Values',
    supportStyle: 'What support feels helpful',
    boundaries: 'Boundaries and personal space',
    relationships: 'Important relationships',
    aspirations: 'Hopes and goals',
    preferences: 'Personal preferences',
    humour: 'Sense of humour',
    background: 'Personal background',
    preferredName: 'Her preferred name',
    likesAndDislikes: 'Likes and things to avoid',
    displayName: 'Name she chose for Mine',
    additionalPreference: 'Additional preference or correction'
  };
  const lines = ['MINE PAIRING STORAGE (read-only)'];
  if (!pairing) {
    lines.push('Pairing status: not started', 'No pairing answers have been stored yet.');
  } else {
    const status = ['in_progress', 'review', 'completed'].includes(pairing.status)
      ? pairing.status.replace('_', ' ')
      : 'needs attention (unknown status)';
    lines.push('Pairing status: ' + status);
    const coveredTopics = Array.isArray(pairing.coveredTopics) ? pairing.coveredTopics : [];
    const askedTopics = Array.isArray(pairing.askedTopics) ? pairing.askedTopics : [];
    if (coveredTopics.length) lines.push('Topics she has naturally shared: ' + coveredTopics.join(', '));
    if (askedTopics.length) lines.push('Topics Mine has gently explored: ' + askedTopics.join(', '));
    if (Number.isInteger(pairing.step)) {
      lines.push('Discovery prompts offered: ' + Math.min(Math.max(pairing.step, 0), PAIRING_TOPICS.length) + '/' + PAIRING_TOPICS.length);
    }
    if (pairing.startedAt) lines.push('Started: ' + String(pairing.startedAt));
    if (pairing.completedAt) lines.push('Completed: ' + String(pairing.completedAt));
    const answers = pairing.answers && typeof pairing.answers === 'object' && !Array.isArray(pairing.answers)
      ? pairing.answers
      : {};
    lines.push('', 'PAIRING ANSWERS');
    const entries = Object.entries(labels).filter(([key]) => answers[key] && answers[key] !== 'Skipped');
    if (!entries.length) lines.push('No answers saved.');
    else for (const [key, label] of entries) lines.push('• ' + label + ': ' + String(answers[key]).slice(0, 300));
    const observations = Array.isArray(pairing.observations) ? pairing.observations.slice(-12) : [];
    if (observations.length) {
      lines.push('', 'RECENT CONVERSATION NOTES');
      for (const item of observations) {
        const note = String(item?.text || '').trim();
        if (note) lines.push('• ' + note.slice(0, 240));
      }
    }
    const skipped = Object.keys(labels).filter((key) => answers[key] === 'Skipped').map((key) => labels[key]);
    if (skipped.length) lines.push('Skipped: ' + skipped.join(', '));
  }
  lines.push('', 'SAVED PROFILE');
  lines.push('Mine display name: ' + (String(mineExperience.displayName || '').trim() || '(default name)'));
  const preferences = Array.isArray(mineExperience.chatPreferences) ? mineExperience.chatPreferences : [];
  lines.push('Her saved chat preferences:');
  if (!preferences.length) lines.push('• None saved');
  else for (const preference of preferences.slice(0, 40)) lines.push('• ' + String(preference).slice(0, 240));
  const preferenceProfile = Array.isArray(mineExperience.preferenceProfile) ? mineExperience.preferenceProfile.slice(-32) : [];
  lines.push('', 'STRUCTURED EXPLICIT PREFERENCES');
  if (!preferenceProfile.length) lines.push('• None saved');
  else for (const item of preferenceProfile) {
    const sentiment = item?.sentiment === 'negative' ? 'dislikes/avoids' : 'likes/prefers';
    const confidence = Math.round(Math.max(0, Math.min(1, Number(item?.confidence) || 0)) * 100);
    lines.push('• ' + sentiment + ' [' + String(item?.category || 'general') + '; ' + confidence + '% confidence]: ' + String(item?.text || '').slice(0, 180));
  }
  return lines.join('\n');
}
