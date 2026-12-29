const STOP_WORDS = new Set(['about','after','again','also','among','because','been','being','between','could','does','doing','from','have','having','into','just','more','most','other','over','same','some','such','than','that','their','there','these','they','this','those','through','under','very','what','when','where','which','while','with','would','your','you','the','and','for','are','was','were','how','who','why','can','did','has','had','its','our','out','not','but','all','any','his','her','she','him','them','then','now','today','is','in','on','to','of','a','an','or','as']);
const QUESTION_WORDS = new Set(['latest','current','currently','newest','recent','stable','version','release','released','releases','lts','what','who','when','where','why','how','which','is','are','was','were','does','did','do','the','for','and','about']);
const SMALL_TALK = /^(hi|hello|hey|heyy|yo|morning|good morning|good afternoon|good evening|how are you|how're you|how r u|what's up|whats up|sup|thanks|thank you|lol|lmao|😂+|🤣+)\b/i;
const PERSONAL_OR_CREATIVE = /\b(how are you|how do you feel|what do you think|do you think i|what should i say|help me write|write (?:me )?(?:a|an|the)|rewrite|translate|make this sound|reply to (?:this|that|her|him|them)|can you help me|tell me a joke)\b/i;
const FACTUAL_CUES = /\b(latest|current|currently|today|yesterday|this week|recent|news|price|cost|population|president|prime minister|ceo|founder|capital|election|score|results|release date|version|weather|forecast|exchange rate|meaning|definition|history|cause|causes|how does|how do|how is|how are|why does|why do|who is|who was|what is|what are|what was|what were|when did|when was|where is|where was|compare|versus| vs |research|verify|fact check)\b/i;
function tokens(value) { return [...new Set(String(value || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/node\.js/g, ' node js ').match(/[a-z0-9]{2,}/g) || [])].filter((word) => !STOP_WORDS.has(word)); }
function cleanSentence(value) { return String(value || '').replace(/\s+/g, ' ').trim(); }
function queryAnchors(question) { return tokens(question).filter((word) => !QUESTION_WORDS.has(word)); }
function sentenceRelevance(sentence, anchors, question) {
  const words = new Set(tokens(sentence));
  const matched = anchors.filter((word) => words.has(word));
  if (!anchors.length || !matched.length) return 0;
  const anchorRatio = matched.length / anchors.length;
  if (anchors.length > 1 && anchorRatio < 0.5) return 0;
  const versionIntent = /\b(latest|newest|current|stable|version|release|released|lts)\b/i.test(question);
  if (versionIntent && !/\b(latest|newest|current|stable|version|release|released|lts|\d{1,3}(?:\.\d+){0,2})\b/i.test(sentence)) return 0;
  const numberBonus = /\b\d{1,3}(?:\.\d+){0,2}\b/.test(sentence) ? 0.3 : 0;
  return anchorRatio + matched.length / Math.sqrt(Math.max(words.size, 1)) + numberBonus;
}
export function shouldSelfResearch(value) {
  const text = cleanSentence(value);
  if (text.length < 18 || SMALL_TALK.test(text) || PERSONAL_OR_CREATIVE.test(text)) return false;
  const questionLike = /\?\s*$/.test(text) || /^(who|what|when|where|why|how|which|is|are|was|were|do|does|did|can|could|would)\b/i.test(text);
  if (!questionLike && !FACTUAL_CUES.test(text)) return false;
  if (FACTUAL_CUES.test(text)) return true;
  return questionLike && tokens(text).length >= 5;
}
export function buildSelfResearchAnswer(question, research) {
  const sources = Array.isArray(research?.sources) ? research.sources : [];
  const anchors = queryAnchors(question);
  if (sources.length < 2 || anchors.length < 1) return null;
  const candidates = [];
  for (const source of sources) {
    const content = [source.pageText, source.pageDescription, source.snippet].filter(Boolean).join('. ');
    const sentences = content.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map(cleanSentence).filter((s) => s.length >= 25 && s.length <= 420);
    for (const sentence of sentences) { const score = sentenceRelevance(sentence, anchors, question); if (score >= 0.55) candidates.push({ sentence, score, url: source.url }); }
  }
  candidates.sort((a,b) => b.score-a.score);
  const selected = [], seen = new Set(), domains = new Set();
  for (const item of candidates) { let host=''; try { host=new URL(item.url).hostname.replace(/^www\./,'').toLowerCase(); } catch {} if (!host || seen.has(item.sentence.toLowerCase()) || domains.has(host)) continue; seen.add(item.sentence.toLowerCase()); domains.add(host); selected.push(item); if (selected.length===3) break; }
  if (selected.length < 2 || domains.size < 2) return null;
  // Return the answer itself, never a search diary, source list, or raw links.
  return selected
    .map((item) => item.sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 900);
}