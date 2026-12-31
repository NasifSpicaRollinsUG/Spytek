import { getBotSettings, updateBotSettings } from './store.js';
import { generateFeatureAwarenessMessage } from './brain.js';
import packageJson from '../package.json' with { type: 'json' };

export const FEATURE_AWARENESS_RELEASE_ID = String(packageJson.version || 'unknown');

export const VERIFIED_FEATURE_CAPABILITIES = Object.freeze([
  {
    area: 'Personal understanding',
    status: 'available in this release',
    facts: [
      'Abbie can adapt explanations, examples, pacing and communication to evidence-backed preferences and current context.',
      'Users can inspect their private personalization profile with !personalization show.',
      'Users can request a private personalization reset with !personalization clear and confirm it with !personalization confirm; !personalization cancel cancels the request.',
      'Tentative hypotheses are kept distinct from confirmed observations and are not presented as facts.',
      'Explicit goals and temporary situational context can be retained with evidence and expiry rules.',
      'Relationship continuity uses evidence-backed events rather than invented numerical intimacy scores.',
      'Mine optional proactive messages are generated through her own private reasoning and can be declined when no appropriate reason is supported.',
      'Group participants can privately inspect or clear only their own personalization for that group.'
    ]
  },
  {
    area: 'Identity and privacy',
    status: 'available in this release',
    facts: [
      'Abbie and Mine keep separate identities and private memory scopes.',
      'Group participant personalization is scoped to the individual participant and the current group.',
      'Users can ask questions about available features with !updates.'
    ]
  },
  {
    area: 'WhatsApp Status intelligence',
    status: 'available in this release',
    facts: [
      'The verified owner can list eligible personal and group Status updates received by the linked WhatsApp account with !statuses and clear the list with !statuses clear.',
      'Status text and captions are retained for no longer than 24 hours and are kept separate from chat archives, Abbie and Mine memories, and general learning.',
      'Abbie is instructed to send an emoji reaction for every eligible text, image, video, animated GIF, audio, document or sticker Status; for personal Statuses she may also send a private reply, while group Statuses receive reactions only.',
      'Automatic Status interactions can be paused or resumed by the verified owner with !statuses interactions off or !statuses interactions on.',
      'Status media downloads are capped at 2 MiB; the current implementation does not download media and therefore uses only supplied captions and media-type metadata, without pretending to see or hear the media.',
      'Native reposting of another person’s Status is not exposed by Baileys; reposting remains a manual WhatsApp action requiring the owner’s approval.'
    ]
  },
  {
    area: 'Feature awareness',
    status: 'available in this release',
    facts: [
      'Abbie can explain the currently recorded capability inventory in response to !updates.',
      'New release announcements are generated from the verified capability inventory rather than fixed announcement wording.'
    ]
  }
]);

export function formatVerifiedFeatureContext() {
  return [
    'VERIFIED SPYTEK CAPABILITY INVENTORY',
    'Release: ' + FEATURE_AWARENESS_RELEASE_ID,
    ...VERIFIED_FEATURE_CAPABILITIES.map((item) =>
      item.area + ' (' + item.status + '):\n' + item.facts.map((fact) => '- ' + fact).join('\n')
    )
  ].join('\n\n');
}

function normalizeJid(value) {
  const jid = String(value || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid') ? jid : '';
}

export async function trackFeatureAwarenessUser(value, now = Date.now()) {
  const jid = normalizeJid(value);
  if (!jid) return false;
  await updateBotSettings((current) => {
    const users = Array.isArray(current.featureAwarenessUsers) ? current.featureAwarenessUsers : [];
    const existing = users.find((item) => normalizeJid(item?.jid) === jid);
    const activeCutoff = now - 90 * 24 * 60 * 60 * 1000;
    const next = users.filter((item) => normalizeJid(item?.jid) !== jid && Number(item?.lastSeenAt) >= activeCutoff);
    next.push({
      jid,
      lastSeenAt: now,
      optedOut: Boolean(existing?.optedOut),
      announcedReleaseId: existing?.announcedReleaseId || null
    });
    return { ...current, featureAwarenessUsers: next.slice(-2000) };
  });
  return true;
}

export async function setGlobalFeatureAnnouncementsEnabled(enabled) {
  await updateBotSettings((current) => ({ ...current, featureAnnouncementsEnabled: Boolean(enabled) }));
  return Boolean(enabled);
}

export async function setFeatureAwarenessOptOut(value, optedOut) {
  const jid = normalizeJid(value);
  if (!jid) return false;
  await trackFeatureAwarenessUser(jid);
  await updateBotSettings((current) => ({
    ...current,
    featureAwarenessUsers: (current.featureAwarenessUsers || []).map((item) =>
      normalizeJid(item?.jid) === jid ? { ...item, optedOut: Boolean(optedOut) } : item
    )
  }));
  return true;
}

export async function getFeatureUpdatesReply({ conversationId, mode = 'explain' } = {}) {
  return generateFeatureAwarenessMessage({
    conversationId,
    mode,
    capabilityContext: formatVerifiedFeatureContext()
  });
}

let announcementCycle = null;

async function runAnnouncementCycle(sock, { now, activeWithinMs }) {
  if (!sock || typeof sock.sendMessage !== 'function') return { sent: 0, skipped: 0 };
  const settings = await getBotSettings();
  const users = Array.isArray(settings.featureAwarenessUsers) ? settings.featureAwarenessUsers : [];
  if (settings.featureAnnouncementsEnabled === false) return { sent: 0, skipped: users.length };
  const eligible = users.filter((user) => {
    const jid = normalizeJid(user?.jid);
    return jid && !user.optedOut && user.announcedReleaseId !== FEATURE_AWARENESS_RELEASE_ID &&
      Number.isFinite(Number(user.lastSeenAt)) && now - Number(user.lastSeenAt) <= activeWithinMs;
  });
  if (!eligible.length) return { sent: 0, skipped: users.length };
  // Deliver the short release alert separately to each eligible private chat.
  // Detailed capability information remains available only when that user asks !updates.
  const batch = eligible.slice(0, 25);
  const announcement = await generateFeatureAwarenessMessage({
    conversationId: 'release-announcement',
    mode: 'announcement',
    capabilityContext: formatVerifiedFeatureContext()
  });
  if (!announcement) return { sent: 0, skipped: eligible.length };
  let sent = 0;
  let skipped = users.length - batch.length;
  for (const user of batch) {
    const jid = normalizeJid(user?.jid);
    const latest = await getBotSettings();
    if (latest.featureAnnouncementsEnabled === false) {
      skipped += batch.length - sent - skipped;
      break;
    }
    const current = (latest.featureAwarenessUsers || []).find((item) => normalizeJid(item?.jid) === jid);
    if (!current || current.optedOut || current.announcedReleaseId === FEATURE_AWARENESS_RELEASE_ID) {
      skipped += 1;
      continue;
    }
    try {
      await sock.sendMessage(jid, { text: announcement });
      await updateBotSettings((current) => ({
        ...current,
        featureAwarenessUsers: (current.featureAwarenessUsers || []).map((item) =>
          normalizeJid(item?.jid) === jid ? { ...item, announcedReleaseId: FEATURE_AWARENESS_RELEASE_ID } : item
        )
      }));
      sent += 1;
    } catch (error) {
      console.warn('Feature-awareness announcement delivery failed:', error.message);
      skipped += 1;
    }
  }
  return { sent, skipped };
}

export function processFeatureAwarenessAnnouncements(sock, options = {}) {
  if (announcementCycle) return announcementCycle;
  const now = Number(options.now) || Date.now();
  const activeWithinMs = Number(options.activeWithinMs) || 90 * 24 * 60 * 60 * 1000;
  announcementCycle = runAnnouncementCycle(sock, { now, activeWithinMs })
    .finally(() => { announcementCycle = null; });
  return announcementCycle;
}
