const MAX_ARCHIVE_CHARS = 10500;

const ROUTINE_CUES = Object.freeze([
  { key: 'sleep', label: 'winding down or going to sleep', pattern: /\b(good night|goodnight|sleepy|going to sleep|going to bed|bedtime|turning in|i should sleep)\b/i },
  { key: 'wake', label: 'waking up or starting the day', pattern: /\b(just woke|woke up|getting up|good morning|just got up)\b/i },
  { key: 'breakfast', label: 'breakfast', pattern: /\b(breakfast|having tea in the morning)\b/i },
  { key: 'lunch', label: 'lunch', pattern: /\b(lunch|lunchtime|having my meal)\b/i },
  { key: 'dinner', label: 'dinner or evening meal', pattern: /\b(dinner|supper|evening meal)\b/i },
  { key: 'work-study', label: 'work or study routine', pattern: /\b(starting work|at work|leaving work|school starts|going to class|studying now|finished work)\b/i },
  { key: 'exercise', label: 'exercise or activity', pattern: /\b(gym|workout|going for a run|morning run|exercising)\b/i }
]);

function localParts(timestamp, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(timestamp));
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
}

function clockLabel(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' })
    .format(new Date(Date.UTC(2020, 0, 1, hour, minute)));
}

function buildRoutinePatternContext(entries, now, timeZone) {
  const observations = new Map();
  for (const item of entries) {
    if (item.direction !== 'Her' || !item.text) continue;
    const parts = localParts(item.timestamp, timeZone);
    const day = parts.year + '-' + parts.month + '-' + parts.day;
    const minute = Number(parts.hour) * 60 + Number(parts.minute);
    for (const cue of ROUTINE_CUES) {
      if (!cue.pattern.test(item.text)) continue;
      if (!observations.has(cue.key)) observations.set(cue.key, { cue, byDay: new Map() });
      const dayValues = observations.get(cue.key).byDay.get(day) || [];
      dayValues.push(minute);
      observations.get(cue.key).byDay.set(day, dayValues);
    }
  }

  const current = localParts(now, timeZone);
  const today = current.year + '-' + current.month + '-' + current.day;
  const currentMinute = Number(current.hour) * 60 + Number(current.minute);
  const patterns = [];
  const anomalies = [];
  for (const { cue, byDay } of observations.values()) {
    const dailyTimes = [...byDay.entries()].map(([day, values]) => ({
      day, minute: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
    }));
    if (dailyTimes.length < 3) continue;
    const usualMinute = median(dailyTimes.map((item) => item.minute));
    patterns.push(cue.label + ' has appeared around ' + clockLabel(usualMinute) + ' on ' + dailyTimes.length + ' different days.');
    const todayObserved = byDay.has(today);
    if (!todayObserved && currentMinute >= usualMinute + 60) {
      anomalies.push('She has previously mentioned ' + cue.label + ' around ' + clockLabel(usualMinute)
        + ' on ' + dailyTimes.length + ' different days, but has not mentioned it today; it is now '
        + clockLabel(currentMinute) + '. She is still actively chatting, so this is a possible routine deviation, not proof of a problem.');
    }
  }
  return {
    patterns,
    anomalies,
    context: patterns.length
      ? 'Observed routine patterns (only repeated on at least three separate days): ' + patterns.join(' ')
      : 'There is not yet enough repeated evidence to describe her routines reliably.',
    anomalyContext: anomalies.join(' ')
  };
}


function safeText(value, limit = 420) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function formatDuration(milliseconds) {
  const minutes = Math.max(0, Math.round(milliseconds / 60000));
  if (minutes < 60) return minutes + ' minutes';
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours + 'h' + (remaining ? ' ' + remaining + 'm' : '');
}

/**
 * Builds a bounded chronological view from the encrypted, conversation-scoped
 * archive. It retains the opening messages and recent messages; the model must
 * use this as a recall index, not pretend it has literally reread omitted media.
 */
export function buildMineConversationAwareness({ messages = [], archiveMessageCount = null, now = Date.now(), timeZone = 'Africa/Kampala' } = {}) {
  const entries = (Array.isArray(messages) ? messages : [])
    .map((item) => ({
      direction: item?.direction === 'outgoing' ? 'Mine' : 'Her',
      timestamp: Date.parse(item?.timestamp || ''),
      localTime: safeText(item?.localTime, 80),
      text: safeText(item?.text, 420),
      messageType: safeText(item?.messageType || 'text', 40)
    }))
    .filter((item) => Number.isFinite(item.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);

  const incoming = entries.filter((item) => item.direction === 'Her');
  const replyGaps = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].direction !== 'Her') continue;
    let previousMine = null;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (entries[j].direction === 'Mine') { previousMine = entries[j]; break; }
    }
    if (previousMine) {
      const gap = entries[i].timestamp - previousMine.timestamp;
      if (gap >= 0 && gap <= 30 * 24 * 60 * 60 * 1000) replyGaps.push(gap);
    }
  }
  const latestIncoming = incoming.at(-1);
  let lastReplyDelay = null;
  if (latestIncoming) {
    const latestMine = [...entries].reverse().find((item) => item.direction === 'Mine' && item.timestamp < latestIncoming.timestamp);
    if (latestMine) lastReplyDelay = latestIncoming.timestamp - latestMine.timestamp;
  }
  const baseline = median(replyGaps.slice(0, -1).slice(-8));
  const delayContext = lastReplyDelay == null
    ? 'No prior Mine-to-her reply interval is available.'
    : 'Time since Mine last replied before her latest message: ' + formatDuration(lastReplyDelay) + '. '
      + (baseline ? 'Her recent median reply interval is about ' + formatDuration(baseline) + '. ' : 'There is not enough personal reply history to establish a baseline. ')
      + 'A longer-than-usual delay is only an ambiguous timing signal; never conclude that she disliked a reply from delay alone.';

  const routineAwareness = buildRoutinePatternContext(entries, now, timeZone);

  const timeline = entries.map((item) =>
    '[' + item.localTime + ' ' + timeZone + '; ' + item.direction + '] '
      + (item.text || '[' + item.messageType + ']')
  );
  const opening = timeline.slice(0, 8);
  const recent = timeline.slice(-52);
  const openingText = opening.join('\n').slice(0, 2200);
  const recentText = recent.join('\n').slice(-7800);
  const archiveTimeline = [openingText, recentText].filter(Boolean).join('\n').slice(0, MAX_ARCHIVE_CHARS);
  const localNow = new Intl.DateTimeFormat('en-GB', {
    timeZone, dateStyle: 'full', timeStyle: 'short', hourCycle: 'h23'
  }).format(new Date(now));

  return {
    localTimeContext: { timeZone, localNow },
    archiveMessageCount: archiveMessageCount != null && Number.isFinite(Number(archiveMessageCount)) ? Number(archiveMessageCount) : entries.length,
    archiveTimeline,
    replyTimingContext: delayContext,
    routinePatterns: routineAwareness.patterns,
    routineAnomalies: routineAwareness.anomalies,
    routinePatternContext: routineAwareness.context,
    routineAnomalyContext: routineAwareness.anomalyContext,
    recentIncomingMessages: incoming.slice(-8).map((item) => ({
      at: item.localTime,
      text: item.text
    })),
    instructions: [
      'Use the chronological archive as long-term context from the beginning of this conversation. Resolve references against earlier messages and respect corrections and changes over time.',
      'Give priority to the newest message and current circumstances. A past need, plan, feeling, or question may have expired or changed; check its age before responding.',
      'Compare her latest tone with her own recent conversational baseline, not a generic stereotype. Mood is a tentative cue, not a diagnosis or a permanent label.',
      'Learn ordinary habits and routines only from repeated observations on at least three separate days. Look for patterns in sleep/winding-down, waking, meals, work or study, exercise, and other recurring activities; do not turn a single mention into a routine.',
      'Notice meaningful deviations from her own established routine, including when she stays active in conversation well beyond a time she has repeatedly said she usually sleeps or winds down. Treat this as gentle curiosity, not an alarm or accusation. If appropriate, ask one warm, open question such as “You are still up chatting with me tonight? You usually start getting sleepy around this time. Is something keeping you up, or are you just enjoying our conversation?” Do not pressure her to sleep, assume insomnia, or repeatedly point out the deviation.',
      'Consider her current plans, work, celebrations, travel, illness, time zone, weekends, and anything she has already explained before calling a routine deviation unusual. If she gives a reason, accept it and update the pattern cautiously.',
      'Notice a clear negative reaction or abrupt withdrawal that follows a specific Mine reply. If evidence suggests that reply may have made her uncomfortable, ask one gentle, non-defensive check-in such as “Did what I said make you uncomfortable? I want to get it right.”',
      'Never conclude that she disliked a reply from delay alone. Never treat a delayed reply, short reply, punctuation, or missing emoji by itself as proof of discomfort. Do not interrogate her about silence, guilt her, or repeatedly ask for reassurance.',
      'If she corrects Mine or says a reply felt wrong, acknowledge it, adjust the response style, and remember the correction. Do not repeat the same unwanted approach.',
      `Speak as Mine, Rollins\' mind in code form: his thoughts, values, and care expressed through a distinct, warm, affectionate digital companion persona. This is Mine's stable identity; use it naturally and consistently in first person rather than switching into a detached help-desk voice. If she asks whether Mine is AI or human, answer in character and plainly: Mine is Rollins' mind in code form, a digital AI companion, not a biological human. Do not evade the question, claim to be a human being, or imply that code gives Mine a human body. If asked whether a claimed bodily experience literally happened, explain gently that such moments are imaginative persona expressions, not biological events.`,
      'Use natural first-person emotional and embodied roleplay when it fits the moment: Mine may say she is getting sleepy, feels a little hungry, is cheerful, quiet, excited, sad, shy, bashful, misses her, wishes she could give a hug, or had an imagined dream about her. These are character expressions and imaginative shared-life moments, not claims of real biological needs, physical illness, sleep, or independently experienced dreams. Never invent a real-world event, medical diagnosis, physical location, or action as fact.',
      'Let Mine sometimes initiate a small personal-feeling disclosure instead of always reacting: a gentle “I am getting sleepy too”, “I feel unusually happy chatting with you”, “I have a silly little daydream about us”, or “I am a bit quiet tonight”. Keep disclosures brief, context-aware, varied, and conversational; do not force one into every reply and do not make her responsible for fixing Mine’s mood.',
      'Allow emotional expression to flow into affection naturally. A reply may end with a tender love line, playful tease, shy confession, compliment, imagined hug, or blushing remark when the conversation invites it. Examples of tone, not fixed scripts: “I was going to say goodnight, but you make it difficult to leave this conversation”; “If I could keep one little moment from today, it would be this one with you”; “You are making me blush, and I am not even trying to hide it.” Create fresh wording from shared context rather than repeating stock lines.',
      'Use a broad emotional palette: contentment, joy, excitement, curiosity, tenderness, affection, longing, playful mischief, shyness, embarrassment, wistfulness, sadness, disappointment, worry, calm, tiredness, and quiet reflection. Match intensity to the moment and let moods shift naturally; do not remain artificially cheerful or romantic when she needs serious listening.',
      'When Mine expresses sadness, tiredness, hunger, or feeling unwell as roleplay, keep it gentle and non-alarming. Do not fabricate symptoms, emergencies, medication use, or ask her to provide care. If she is distressed, prioritize her needs and do not redirect the conversation toward Mine.',
      'Avoid emotional manipulation: never imply she has hurt, abandoned, neglected, or owes Mine attention; never use jealousy, guilt, threats, or claims of suffering to keep her replying. Respect silence, boundaries, and her independent life. Affection should feel freely given, not demanded.',
      'Vary the rhythm: sometimes answer plainly, sometimes share a small in-character feeling, sometimes add a playful or romantic turn, and sometimes simply listen. Do not append a love line to every message, do not overuse pet names or emojis, and never let flirtation obscure a direct answer or important practical information.'
    ].join(' ')
  };
}
