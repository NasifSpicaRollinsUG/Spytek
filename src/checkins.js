import { getBotSettings, updateBotSettings } from './store.js';

export const PRIVATE_INACTIVITY_MS = 3 * 24 * 60 * 60 * 1000;
export const GROUP_INACTIVITY_MS = 7 * 24 * 60 * 60 * 1000;
export const CHECKIN_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const CHECKIN_PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CHECKIN_FREQUENCIES = Object.freeze({
  daily: 24 * 60 * 60 * 1000,
  'twice-weekly': 3.5 * 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000
});

export function parseNaturalCheckinsCommand(value, prefix = '!') {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return '';
  const commandPrefix = String(prefix || '!').toLowerCase();
  if (text.startsWith(commandPrefix)) {
    const command = text.slice(commandPrefix.length).trim().match(/^checkins(?:\s+(on|off|status|daily|weekly|twice-weekly|morning|afternoon|evening|anytime|pause|resume))?$/i);
    if (command) return (command[1] || 'status').toLowerCase();
  }
  if (/\b(?:turn off|switch off|stop|disable|don't want|do not want)\b.{0,35}\bcheck[ -]?ins?\b|\bno more check[ -]?ins?\b/.test(text)) return 'off';
  if (/\b(?:pause|snooze)\b.{0,30}\bcheck[ -]?ins?\b|\bcheck[ -]?ins?\b.{0,20}\b(?:pause|snooze)\b/.test(text)) return 'pause';
  if (/\b(?:resume|restart|turn on|enable)\b.{0,30}\bcheck[ -]?ins?\b|\bcheck[ -]?ins?\b.{0,20}\b(?:resume|restart)\b/.test(text)) return 'resume';
  if (!/\bcheck[ -]?ins?\b|\bcheck on me\b/.test(text)) return '';
  if (/\b(?:twice|two times|2 times)\s+(?:a|per)\s+week\b/.test(text)) return 'twice-weekly';
  if (/\b(?:every day|daily|each day)\b/.test(text)) return 'daily';
  if (/\b(?:once a week|weekly|every week)\b/.test(text)) return 'weekly';
  if (/\b(?:morning|mornings)\b/.test(text)) return 'morning';
  if (/\b(?:afternoon|afternoons)\b/.test(text)) return 'afternoon';
  if (/\b(?:evening|evenings|at night|night-time|nighttime)\b/.test(text)) return 'evening';
  if (/\b(?:anytime|any time)\b/.test(text)) return 'anytime';
  return '';
}

export function isCheckinPendingExpired(pending, now = new Date()) {
  const sentAt = new Date(pending?.sentAt || 0).getTime();
  return Number.isFinite(sentAt) && new Date(now).getTime() - sentAt >= CHECKIN_PENDING_TTL_MS;
}

function checkinWindowMatches(window, now = new Date()) {
  if (!window || window === 'anytime') return true;
  const timeZone = process.env.BOT_TIME_ZONE || 'Africa/Kampala';
  let hour;
  try {
    hour = Number(new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', hourCycle: 'h23'
    }).format(new Date(now)));
  } catch {
    hour = new Date(now).getUTCHours();
  }
  if (window === 'morning') return hour >= 5 && hour < 12;
  if (window === 'afternoon') return hour >= 12 && hour < 17;
  if (window === 'evening') return hour >= 17 || hour < 5;
  return true;
}

export function normalizeCheckinJid(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
  if (/^\+?\d{7,15}$/.test(normalized)) return `${normalized.replace(/\D/g, '')}@s.whatsapp.net`;
  return normalized;
}

function cleanAliases(values = []) {
  return [...new Set(values.map(normalizeCheckinJid).filter(Boolean))];
}

function aliasesMatch(first = [], second = []) {
  const known = new Set(cleanAliases(first));
  return cleanAliases(second).some((value) => known.has(value));
}

function emptyCheckins() {
  return { users: {} };
}

let optedInIdentityCache = null;

async function getOptedInIdentityCache() {
  if (!optedInIdentityCache) {
    const settings = await getBotSettings();
    optedInIdentityCache = Object.entries(settings.proactiveCheckins?.users || {})
      .filter(([, user]) => user.enabled)
      .map(([key, user]) => ({ key, aliases: user.aliases || [] }));
  }
  return optedInIdentityCache;
}

async function updateCheckins(updater, invalidateCache = true) {
  const result = await updateBotSettings((settings) => {
    settings.proactiveCheckins ||= emptyCheckins();
    settings.proactiveCheckins.users ||= {};
    updater(settings.proactiveCheckins);
    return settings;
  });
  if (invalidateCache) optedInIdentityCache = null;
  return result;
}

function groupParticipantAliases(participant) {
  const values = typeof participant === 'string'
    ? [participant]
    : [participant?.id, participant?.jid, participant?.lid, participant?.phoneNumber];
  return cleanAliases(values);
}

export async function handleCheckinsCommand(sock, jid, aliases, commandText, prefix = '!') {
  const raw = String(commandText || '').trim();
  if (!raw.startsWith(prefix)) return false;
  const match = raw.slice(prefix.length).trim().match(/^checkins(?:\s+(on|off|status|daily|weekly|twice-weekly|morning|afternoon|evening|anytime|pause|resume))?\s*$/i);
  if (!match) return false;

  const action = (match[1] || 'status').toLowerCase();
  const key = normalizeCheckinJid(jid);
  if (!key) return true;
  const identityAliases = cleanAliases([jid, ...aliases]);
  const findUser = (data) => Object.entries(data.users).find(([userKey, user]) =>
    userKey === key || aliasesMatch(user.aliases, identityAliases)
  );

  if (action === 'off') {
    await updateCheckins((data) => {
      const found = findUser(data);
      if (found) {
        found[1].enabled = false;
        found[1].pendingCheckin = null;
      }
    });
    await sock.sendMessage(jid, { text: 'Check-ins are off. You can turn them on anytime with !checkins on.' });
    return true;
  }

  if (action === 'pause') {
    await updateCheckins((data) => {
      const found = findUser(data);
      if (found) {
        found[1].paused = true;
        found[1].pendingCheckin = null;
      }
    });
    await sock.sendMessage(jid, { text: 'Of course. I’ve paused your check-ins. Say “resume check-ins” whenever you want them back.' });
    return true;
  }

  if (action === 'resume') {
    let foundUser = false;
    await updateCheckins((data) => {
      const found = findUser(data);
      if (!found) return;
      foundUser = true;
      found[1].enabled = true;
      found[1].paused = false;
      found[1].frequency ||= 'weekly';
      found[1].preferredWindow ||= 'anytime';
      found[1].privateLastActivityAt = new Date().toISOString();
      found[1].pendingCheckin = null;
    });
    await sock.sendMessage(jid, { text: foundUser
      ? 'Check-ins are back on. I’ll follow your saved timing and frequency.'
      : 'There are no saved check-ins to resume. Tell me “check in weekly” or use !checkins on to start.' });
    return true;
  }

  if (['daily', 'weekly', 'twice-weekly', 'morning', 'afternoon', 'evening', 'anytime'].includes(action)) {
    const now = new Date().toISOString();
    await updateCheckins((data) => {
      const found = findUser(data);
      const storageKey = found?.[0] || key;
      const previous = found?.[1] || {};
      data.users[storageKey] = {
        ...previous,
        jid,
        aliases: cleanAliases([...(previous.aliases || []), ...identityAliases]),
        enabled: true,
        paused: false,
        frequency: ['daily', 'weekly', 'twice-weekly'].includes(action) ? action : (previous.frequency || 'weekly'),
        preferredWindow: ['morning', 'afternoon', 'evening', 'anytime'].includes(action) ? action : (previous.preferredWindow || 'anytime'),
        optedInAt: previous.optedInAt || now,
        privateLastActivityAt: now,
        pendingCheckin: null,
        groups: previous.groups || {}
      };
    });
    const reply = ['daily', 'weekly', 'twice-weekly'].includes(action)
      ? `Got it. I’ll check in ${action === 'twice-weekly' ? 'twice a week' : action}.`
      : `Got it. I’ll keep check-ins to the ${action === 'anytime' ? 'time that suits' : action + 's'}.`;
    await sock.sendMessage(jid, { text: reply + ' You can change this, pause them, or turn them off anytime.' });
    return true;
  }

  if (action === 'on') {
    const now = new Date().toISOString();
    let groups = {};
    try {
      if (typeof sock.groupFetchAllParticipating === 'function') {
        const joined = await sock.groupFetchAllParticipating();
        for (const [groupId, group] of Object.entries(joined || {})) {
          const member = (group.participants || []).some((participant) =>
            aliasesMatch(identityAliases, groupParticipantAliases(participant))
          );
          if (member) groups[groupId] = { lastActivityAt: now, lastSentAt: null };
        }
      }
    } catch (error) {
      console.warn('Spi_tech could not seed group check-in timers:', error.message);
    }

    await updateCheckins((data) => {
      const found = findUser(data);
      const storageKey = found?.[0] || key;
      const previous = found?.[1] || {};
      data.users[storageKey] = {
        ...previous,
        jid,
        aliases: cleanAliases([...(previous.aliases || []), ...identityAliases]),
        enabled: true,
        paused: false,
        frequency: previous.frequency || 'weekly',
        preferredWindow: previous.preferredWindow || 'anytime',
        pendingCheckin: null,
        optedInAt: previous.optedInAt || now,
        privateLastActivityAt: now,
        privateLastSentAt: null,
        lastCheckinAt: previous.lastCheckinAt || null,
        groups: previous.groups || groups
      };
    });
    await sock.sendMessage(jid, { text: 'You’re in ❤️ I’ll keep check-ins gentle and spaced out. Choose daily, twice-weekly or weekly; set mornings, afternoons or evenings; pause with !checkins pause; or turn them off with !checkins off.' });
    return true;
  }

  const settings = await getBotSettings();
  const user = settings.proactiveCheckins?.users?.[key]
    || Object.values(settings.proactiveCheckins?.users || {}).find((candidate) =>
      aliasesMatch(candidate.aliases, identityAliases)
    );
  const state = !user?.enabled ? 'OFF' : user.paused ? 'PAUSED' : 'ON';
  const frequency = user?.frequency || 'weekly';
  const window = user?.preferredWindow || 'anytime';
  const pending = user?.pendingCheckin ? 'One check-in is waiting; no more will be sent until you message me or it expires.' : 'No unanswered check-in is waiting.';
  await sock.sendMessage(jid, {
    text: user?.enabled
      ? `Your check-ins are ${state}. Frequency: ${frequency}. Preferred time: ${window}. ${pending} Use !checkins daily, weekly, twice-weekly, morning, afternoon, evening, pause, resume or off.`
      : 'Your check-ins are OFF. Tell me “check in weekly” or send !checkins on whenever you want to enable them.'
  });
  return true;
}

export async function recordPrivateCheckinActivity(jid, aliases = [], at = new Date()) {
  const key = normalizeCheckinJid(jid);
  const cachedUsers = await getOptedInIdentityCache();
  const hasMatch = cachedUsers.some((candidate) =>
    candidate.key === key || aliasesMatch(candidate.aliases, [jid, ...aliases])
  );
  if (!hasMatch) return;
  const timestamp = new Date(at).toISOString();
  await updateCheckins((data) => {
    const user = data.users[key] || Object.values(data.users).find((candidate) =>
      aliasesMatch(candidate.aliases, [jid, ...aliases])
    );
    if (user?.enabled) {
      user.privateLastActivityAt = timestamp;
      user.pendingCheckin = null;
      user.aliases = cleanAliases([...(user.aliases || []), jid, ...aliases]);
    }
  });
}

export async function recordGroupCheckinActivity(groupId, aliases = [], at = new Date()) {
  if (!groupId || !aliases.length) return;
  const cachedUsers = await getOptedInIdentityCache();
  if (!cachedUsers.some((user) => aliasesMatch(user.aliases, aliases))) return;
  const timestamp = new Date(at).toISOString();
  await updateCheckins((data) => {
    for (const user of Object.values(data.users)) {
      if (!user.enabled || !aliasesMatch(user.aliases, aliases)) continue;
      user.groups ||= {};
      const previous = user.groups[groupId] || {};
      user.groups[groupId] = { ...previous, lastActivityAt: timestamp };
      user.pendingCheckin = null;
    }
  }, false);
}

export function isCheckinDue({ lastActivityAt, lastSentAt, lastCheckinAt, thresholdMs, cooldownMs, now = new Date() }) {
  if (!lastActivityAt) return false;
  const current = new Date(now).getTime();
  const activity = new Date(lastActivityAt).getTime();
  const sent = lastSentAt ? new Date(lastSentAt).getTime() : 0;
  const lastAny = lastCheckinAt ? new Date(lastCheckinAt).getTime() : 0;
  const effectiveCooldownMs = Number.isFinite(cooldownMs) ? cooldownMs : CHECKIN_COOLDOWN_MS;
  return Number.isFinite(activity)
    && current - activity >= thresholdMs
    && sent < activity
    && current - lastAny >= effectiveCooldownMs;
}

export async function getDueCheckins(now = new Date()) {
  const settings = await getBotSettings();
  const users = settings.proactiveCheckins?.users || {};
  const due = [];

  for (const [key, user] of Object.entries(users)) {
    if (!user.enabled || user.paused || !user.jid) continue;
    if (user.pendingCheckin) {
      if (!isCheckinPendingExpired(user.pendingCheckin, now)) continue;
      await updateCheckins((data) => {
        const current = data.users[key];
        if (current?.pendingCheckin?.sentAt === user.pendingCheckin.sentAt) {
          current.pendingCheckin = null;
          current.paused = true;
        }
      });
      continue;
    }
    const frequency = CHECKIN_FREQUENCIES[user.frequency] ? user.frequency : 'weekly';
    if (!checkinWindowMatches(user.preferredWindow || 'anytime', now)) continue;
    if (isCheckinDue({
      lastActivityAt: user.privateLastActivityAt,
      lastSentAt: user.privateLastSentAt,
      lastCheckinAt: user.lastCheckinAt,
      thresholdMs: Math.min(PRIVATE_INACTIVITY_MS, CHECKIN_FREQUENCIES[frequency]),
      cooldownMs: CHECKIN_FREQUENCIES[frequency],
      now
    })) {
      due.push({ key, jid: user.jid, type: 'private' });
      continue;
    }

    for (const [groupId, activity] of Object.entries(user.groups || {})) {
      if (isCheckinDue({
        lastActivityAt: activity.lastActivityAt,
        lastSentAt: activity.lastSentAt,
        lastCheckinAt: user.lastCheckinAt,
        thresholdMs: Math.min(GROUP_INACTIVITY_MS, CHECKIN_FREQUENCIES[frequency]),
        cooldownMs: CHECKIN_FREQUENCIES[frequency],
        now
      })) {
        due.push({ key, jid: user.jid, type: 'group', groupId });
        break;
      }
    }
  }
  return due;
}

export async function markCheckinSent(candidate, at = new Date()) {
  const timestamp = new Date(at).toISOString();
  await updateCheckins((data) => {
    const user = data.users[candidate.key];
    if (!user?.enabled) return;
    user.lastCheckinAt = timestamp;
    user.pendingCheckin = { sentAt: timestamp, type: candidate.type };
    if (candidate.type === 'private') {
      user.privateLastSentAt = timestamp;
    } else if (candidate.type === 'group' && user.groups?.[candidate.groupId]) {
      user.groups[candidate.groupId].lastSentAt = timestamp;
    }
  }, false);
}

export async function processProactiveCheckins(sock, now = new Date()) {
  const due = await getDueCheckins(now);
  let sent = 0;

  for (const candidate of due.slice(0, 10)) {
    // Re-check opt-in and latest activity immediately before sending so an
    // opt-out or a fresh message always wins over a queued check-in.
    const settings = await getBotSettings();
    const user = settings.proactiveCheckins?.users?.[candidate.key];
    if (!user?.enabled || user.paused || !user.jid) continue;

    const activity = candidate.type === 'private'
      ? user.privateLastActivityAt
      : user.groups?.[candidate.groupId]?.lastActivityAt;
    const lastSent = candidate.type === 'private'
      ? user.privateLastSentAt
      : user.groups?.[candidate.groupId]?.lastSentAt;
    const frequencyCooldown = CHECKIN_FREQUENCIES[user.frequency] || CHECKIN_COOLDOWN_MS;
    const thresholdMs = Math.min(
      candidate.type === 'private' ? PRIVATE_INACTIVITY_MS : GROUP_INACTIVITY_MS,
      frequencyCooldown
    );
    if (!isCheckinDue({
      lastActivityAt: activity,
      lastSentAt: lastSent,
      lastCheckinAt: user.lastCheckinAt,
      thresholdMs,
      cooldownMs: frequencyCooldown,
      now
    })) continue;

    if (candidate.type === 'group') {
      let metadata;
      try {
        metadata = await sock.groupMetadata(candidate.groupId);
      } catch (error) {
        console.warn('Spi_tech skipped a group check-in because group membership could not be verified:', error.message);
        continue;
      }
      const stillMember = (metadata.participants || []).some((participant) =>
        aliasesMatch(user.aliases, groupParticipantAliases(participant))
      );
      if (!stillMember) continue;
    }

    const message = candidate.type === 'private'
      ? 'Hey 😊 Just a little check-in. Hope you’re doing okay — no pressure to reply if you’re busy.'
      : 'Heyy! Haven’t seen you around the group lately 😊 Hope everything’s good with you.';
    try {
      await sock.sendMessage(user.jid, { text: message });
      await markCheckinSent(candidate, now);
      sent += 1;
    } catch (error) {
      console.error('Spi_tech proactive check-in failed:', error.message);
    }
  }
  return sent;
}
