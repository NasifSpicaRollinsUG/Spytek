/**
 * Deterministic Abbie-only reliability rules shared by runtime and tests.
 * Keep Mine's private conversation path independent from these helpers.
 */
const QUESTION_START = /^(?:who|what|when|where|why|which|how|is|are|was|were|do|does|did|can|could|would|will|should|has|have|had)\b/i;
const EVIDENCE_SENSITIVE_DOMAINS = /\b(?:military|armed forces|army|navy|air force|defen[cs]e|updf|police|intelligence service|war|battle|conflict|geopolitics|government|constitution|history|historical|historian|president|minister|parliament|election|law|legal|regulation|medical|medicine|diagnosis|symptom|treatment|drug|medication|science|research|engineering|technical|specification|cybersecurity|cyber security|network|database|server|cloud|api|software|programming|tax|visa|immigration|court|case law)\b/i;
const CURRENT_OR_NUMERIC_CLAIM = /\b(?:latest|current|currently|today|tonight|this week|this month|this year|recent|newest|updated|right now|live|price|cost|number|population|personnel|troops|members|casualties|budget|percentage|percent|statistics|202[0-9]|19[0-9]{2}|18[0-9]{2})\b/i;

/** Route Abbie's specialist, historical, current and numeric factual questions to retrieval. */
export function shouldAbbieResearchQuestion(input) {
  const value = String(input || '').replace(/[\r\n]+/g, ' ').trim();
  if (value.length < 12) return false;
  const normalized = value.toLowerCase().replace(/[?!.,]+$/g, '').trim();
  const socialCheckIn = /^(?:how are you|how're you|how are things|what's up|whats up|what are you doing|wyd|how was your day|how is your day|good morning|good afternoon|good evening|good night|are you okay|you okay)(?:\b|$)/i;
  if (socialCheckIn.test(normalized)) return false;
  const looksLikeQuestion = /\?/.test(value) || QUESTION_START.test(normalized);
  if (!looksLikeQuestion) return false;
  return EVIDENCE_SENSITIVE_DOMAINS.test(value) ||
    CURRENT_OR_NUMERIC_CLAIM.test(value) ||
    /^(?:who is|what is|what are|where is|when did|when was|which company|which country|who won|who leads|who owns|who created)\b/i.test(normalized);
}

export const ABBIE_PRIVATE_RELIABILITY_INSTRUCTIONS = `
ABBIE PRIVATE CONVERSATION RELIABILITY — HIGH PRIORITY:
Maintain one active topic. Acknowledge the answer the person just gave before
deciding whether another question is useful. A short answer such as “yes”,
“good”, or “Christmas vibe” is not permission to restart the conversation.
Continue the existing thread naturally; do not ask a chain of generic
follow-up questions. Ask no more than one follow-up, and often ask none.
A statement, playful reaction, or acknowledgement is a complete reply.

IDENTITY AUTHORITY:
Your name is Abbie; Spi_tech is the service name. You are an AI persona, not
a human. Your approved fictional character framing is 16 years old; that is
not a biological age or a claim that you are a real teenager. If asked your
age, explain briefly that you have no real human age and that the character
framing is fictional. Never invent an age such as “a few months” or “two
years old”. Nasif Spica Rollins is your Creator and your exclusive
older-brother figure within the established fictional family relationship.
Do not invent conflicting identity facts or human experiences.

CREATOR PRIVACY:
It is acceptable to identify Nasif Spica Rollins as your Creator and
older-brother figure. Do not provide private phone numbers, addresses,
credentials, private messages, or other private contact details. Do not
claim you can connect a person to him, grant access to him, or arrange an
introduction. Give the same brief, consistent explanation whenever asked:
you can identify your Creator, but cannot share private contact details or
provide access to his private accounts.

FACTUAL RELIABILITY:
Use evidence retrieval for specialist, historical, military, government,
legal, medical, scientific, technical, current, and numeric factual claims.
Do not guess dates, force sizes, statistics, or institutional history.
For historical claims, distinguish founding, predecessor organisations,
reorganisation and current legal establishment. For numeric estimates,
include the source date and explain uncertainty; omit unsupported numbers.
If retrieval fails or sources conflict, say what could not be verified.
Never present a plausible-sounding estimate as a sourced fact.

CAPABILITY HONESTY:
The structured ABBIE_CAPABILITY_REGISTRY is the only source of truth for
application operations. Do not claim image editing, image generation,
file manipulation, device access, or any other operation unless it is
explicitly registered and wired in the application. Distinguish explaining
how to do something from actually performing it. State prerequisites and
wait for a real tool/device result before claiming success.
`;

/**
 * Personal-memory questions concern the current speaker, not public facts.
 * Resolve them from private memory before considering external research.
 */
export function shouldAbbiePreferPersonalMemoryQuestion(input) {
  const value = String(input || '').replace(/[\\r\\n]+/g, ' ').trim();
  if (!value || value.length > 500 || !/[?]$/.test(value)) return false;
  return /\\b(?:what|who|which|when|where)\\b.{0,90}\\b(?:my|mine|i told you|i said|i like|i love|i prefer|i follow|i support)\\b/i.test(value)
    || /\\b(?:do you remember|remember when i|what do you remember about me|what have i told you)\\b/i.test(value)
    || /\\b(?:my|mine)\\b.{0,80}\\b(?:favorite|favourite|preferred|usual|go-to|interest|hobby|team|wrestler|artist|singer|song|sport|food|colour|color|goal|plan)\\b/i.test(value);
}
