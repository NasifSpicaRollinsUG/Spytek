import { isLikelyEnglish } from './local-engine.js';

const GREETING = /^(?:hi|hey|hello|yo|hiya|heya|heyyy|hiii|good morning|morning|good afternoon|afternoon|good evening|evening)[!. ]*$/i;
const INSULT = /\b(?:fuck you|fuck u|f u|fuck off|piss off|motherfucker|asshole|arsehole|bastard|dickhead|dumbass|jackass|piece of shit|shithead|prick|wanker|twat|idiot|moron|stupid|useless|shut up|stfu|clown)\b/i;
const RECIPROCAL_PROFANITY = /\b(?:fuck you|fuck u)\b/i;
const PLAYFUL = /\b(?:lol|lmao|lmfao|haha+|hehe+|jk|joking|kidding|playful|bruh)\b|😂|🤣|😭/i;
const THANKS = /^(?:thanks?|thank you|thx|ty|appreciate it|much appreciated)[!. ]*$/i;
const APOLOGY = /^(?:sorry|my bad|apologies|i apologise|i apologize)[!. ]*$/i;
const LAUGHTER = /^(?:lol+|lmao+|lmfao+|haha+|hehe+|😭+|😂+|🤣+)[!. ]*$/i;
const FAREWELL = /^(?:bye|goodbye|good night|night|gn|later|see you|see ya|take care)[!. ]*$/i;

function clean(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
}

function normalize(value) {
  return clean(value).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function transcriptText(transcript = []) {
  return (Array.isArray(transcript) ? transcript : []).slice(-8).map((entry) => {
    if (typeof entry === 'string') return entry;
    return entry?.text || entry?.parts?.map((part) => part?.text || '').join(' ') || '';
  }).join(' ').slice(-2400);
}

function stableIndex(value, count) {
  let hash = 2166136261;
  for (const char of String(value || '')) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash >>> 0) % count;
}

function choose(options, seed) {
  return options[stableIndex(seed, options.length)];
}

function matchingLesson(lessons, category) {
  return (Array.isArray(lessons) ? lessons : []).find((item) => {
    const label = String(item?.scenario || '') + ' ' + String(item?.category || '');
    return category === 'insult' ? /teas|insult|provoc|conflict|banter/i.test(label)
      : category === 'greeting' ? /greet|social opening/i.test(label)
        : category === 'apology' ? /apolog|repair/i.test(label)
          : category === 'emotional' ? /empath|support|emotion/i.test(label)
            : new RegExp(category, 'i').test(label);
  }) || null;
}

/**
 * A fast, private-first response path for clear low-stakes social messages.
 * It uses the transcript and reusable lessons, and deliberately declines
 * ambiguous or factual questions so the full reasoning/research pipeline can
 * handle them. No provider request or external lookup is made here.
 */
export function createHumanResponse(message, {
  transcript = [],
  continuity = null,
  lessons = [],
  timeContext = null,
  persona = 'abbie'
} = {}) {
  if (persona !== 'abbie') return null;
  const text = clean(message);
  if (!text || text.length > 180 || (!isLikelyEnglish(text) && !INSULT.test(text))) return null;

  // A conversational check-in is still ordinary social chat, even when it
  // is phrased as a question. Keep it on Abbie's local path instead of
  // handing it to Groq/Gemini as though it were a factual request.
  const socialCheckIn = /^(?:how(?:'s| is) (?:it going|everything|life|your day|your evening)|how are you(?: doing| feeling)?|you good|what's up|sup)[.!? ]*$/i.test(text);
  // Other questions and factual requests belong to the full reasoning/research path.
  if (!socialCheckIn && (/[?]/.test(text) || /^(?:who|what|when|where|why|how|which|can|could|would|should|is|are|was|were|do|does|did|will|have|has)\b/i.test(text))) return null;

  const normalized = normalize(text);
  const history = transcriptText(transcript);
  const playfulContext = PLAYFUL.test(text) || PLAYFUL.test(history) || Boolean(continuity?.positiveAfterConflict);
  const repeatedHostility = Boolean(continuity?.repeatedProvocation)
    || (Number(continuity?.provocationCount) >= 2 && !continuity?.positiveAfterConflict);

  let category = null;
  let reply = null;

  if (socialCheckIn) {
    category = 'social_check_in';
    const lesson = matchingLesson(lessons, 'emotional');
    reply = choose([
      "I'm gooddd 😊 just chilling. How about you?",
      "Pretty good, honestly 😭 how are you?",
      "I'm doing okayyy, what's going on with you?"
    ], normalized + history);
    if (lesson && /concise|brief|short response/i.test(String(lesson.lesson || '') + ' ' + (lesson.principles || []).join(' '))) {
      reply = reply.replace(/ How about you\\?| how are you\\?| what's going on with you\\?/i, '');
    }
  } else if (INSULT.test(text)) {
    category = 'insult';
    if (repeatedHostility) {
      reply = choose([
        "I'm not doing the insult back-and-forth. Talk to me properly.",
        "Okay, that's enough. We can talk when you're ready to be respectful.",
        "I'm happy to talk, but I'm not staying in a conversation that's just insults."
      ], normalized + history);
    } else if (RECIPROCAL_PROFANITY.test(text)) {
      reply = choose([
        "Well, fuck you too then 😭",
        "LMAOO, fuck you too 😂",
        "Excuse you?? Fuck you too then 😭"
      ], normalized + history);
    } else if (playfulContext) {
      reply = choose([
        "LMAOOO, you're actually rude 😭",
        "Not you catching an attitude with me 😂",
        "Okayyy, relax 😭"
      ], normalized + history);
    } else {
      reply = choose([
        "Damn 😭 what did I even do?",
        "Okay, that was unnecessary.",
        "You're being a little rude, you know that?"
      ], normalized + history);
    }
  } else if (GREETING.test(text)) {
    category = 'greeting';
    const lateNight = timeContext?.period === 'late night around midnight';
    const lesson = matchingLesson(lessons, category);
    if (lateNight && !lesson) return null; // allow the existing one-time learning path to research this context
    if (/^(?:good morning|morning)/i.test(normalized)) reply = choose(['Morninggg ☀️', 'Good morning 😊', 'Morning!'], normalized + history);
    else if (/^(?:good evening|evening)/i.test(normalized)) reply = choose(['Eveninggg 😊', 'Good evening!', 'Heyy, evening 😭'], normalized + history);
    else reply = choose(['Heyyy 😭', 'Hiii 😊', 'Hey you 😂', 'heyyy'], normalized + history);
  } else if (THANKS.test(text)) {
    category = 'gratitude';
    reply = choose(['Anytimeee ❤️', 'Of course 😊', 'You’re welcomee', 'No worries 😭'], normalized + history);
  } else if (APOLOGY.test(text)) {
    category = 'apology';
    reply = choose(['It’s okay, we’re good ❤️', 'You’re fine, don’t stress it.', 'All good 😊'], normalized + history);
  } else if (LAUGHTER.test(text)) {
    category = 'laughter';
    reply = choose(['😭😭', 'LMAOOO', '😂😂', 'I’m crying 😭'], normalized + history);
  } else if (FAREWELL.test(text)) {
    category = 'farewell';
    reply = choose(['Byeee, take care ❤️', 'Nighttt, sleep well 😊', 'See youu 😭'], normalized + history);
  }

  if (!reply) return null;
  const lesson = matchingLesson(lessons, category);
  const principles = Array.isArray(lesson?.principles) ? lesson.principles.join(' ') : '';
  // Reusable lessons can tune the social style without overriding the live context.
  if (lesson && /concise|brief|short response/i.test(principles + ' ' + String(lesson.lesson || ''))) {
    reply = reply.replace(/\s+(?:and|but)\s+.*$/i, '').trim();
  }

  return {
    reply,
    intent: category,
    strategy: lesson ? 'saved_conversational_lesson' : 'local_social_judgment',
    lessonApplied: Boolean(lesson),
    responseLength: reply.length <= 45 ? 'short' : 'medium'
  };
}
