import { generateContextualGroupWelcome, rememberBotReply } from './brain.js';

const pendingWelcomes = new Map();

export function formatGroupWelcome(members = [], generatedText = '') {
  const unique = new Map();
  for (const member of members) {
    const jid = typeof member === 'string' ? member : member?.jid;
    if (!jid || typeof jid !== 'string' || unique.has(jid)) continue;
    const name = typeof member === 'string' ? jid.split('@')[0] : String(member.name || jid.split('@')[0]).trim();
    unique.set(jid, name || jid.split('@')[0]);
  }
  const entries = [...unique.entries()];
  const text = String(generatedText || '').trim().slice(0, 320).trimEnd();
  if (!entries.length || !text) return null;
  const mentions = entries.map(([jid]) => jid);
  const missingMentions = entries
    .map(([jid]) => '@' + jid.split('@')[0].replace(/\D/g, ''))
    .filter((mention) => !text.includes(mention));
  return {
    text: missingMentions.length ? text + '\n' + missingMentions.join(' ') : text,
    mentions
  };
}

export function queueGroupWelcome(sock, groupId, members, delayMs = 5000, generateWelcome = generateContextualGroupWelcome) {
  if (!sock || !groupId || !Array.isArray(members) || !members.length) return false;
  let entry = pendingWelcomes.get(groupId);
  if (!entry) {
    entry = { members: new Map(), timer: null };
    pendingWelcomes.set(groupId, entry);
  }
  for (const member of members) {
    const jid = typeof member === 'string' ? member : member?.jid;
    if (!jid || typeof jid !== 'string') continue;
    const name = typeof member === 'string' ? '' : String(member.name || '').trim();
    if (!entry.members.has(jid)) entry.members.set(jid, { jid, name });
  }
  if (!entry.timer) {
    entry.timer = setTimeout(async () => {
      pendingWelcomes.delete(groupId);
      const joinedMembers = [...entry.members.values()];
      try {
        // Generate after the short batching window so Abbie can use the latest chat.
        const generatedText = await generateWelcome(groupId, joinedMembers);
        const payload = formatGroupWelcome(joinedMembers, generatedText);
        if (!payload) return; // No canned fallback: avoid an automated-sounding message.
        await sock.sendMessage(groupId, payload);
        rememberBotReply(groupId, payload.text);
      } catch (error) {
        console.error('Spi_tech contextual group welcome could not be sent:', error?.message || error);
      }
    }, Math.max(0, Number(delayMs) || 0));
    entry.timer.unref?.();
  }
  return true;
}
