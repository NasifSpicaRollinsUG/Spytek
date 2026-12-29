import { createVoiceNote } from './voice.js';

/** Safely publish WhatsApp chat presence. Presence failures must never block replies. */
async function updatePresence(sock, remoteJid, state, logger = console) {
  if (typeof sock?.sendPresenceUpdate !== 'function' || !remoteJid) return;
  try {
    await sock.sendPresenceUpdate(state, remoteJid);
  } catch (error) {
    logger.warn(`WhatsApp ${state} presence update failed:`, error.message);
  }
}

/** Show composing while the conversational engine is working. */
export async function withComposingPresence(sock, remoteJid, operation, { logger = console } = {}) {
  await updatePresence(sock, remoteJid, 'composing', logger);
  try {
    return await operation();
  } finally {
    await updatePresence(sock, remoteJid, 'paused', logger);
  }
}

/** Keep research invisible in the chat; retain the progress callback contract. */
export async function withResearchProgress(sock, remoteJid, operation, { enabled = true } = {}) {
  if (!enabled) return operation(async () => {});
  return operation(async () => {});
}

/** Remove false text-only claims from spoken replies while preserving useful content. */
export function sanitizeVoiceReplyText(text) {
  const answer = String(text || '').trim();
  if (!answer) return '';
  const denial = /\b(?:i(?:'m| am)\s+(?:(?:just|only|all)\s+)?(?:a\s+)?text[- ]based|i(?:'m| am)\s+(?:only\s+)?text[- ]only|i\s+(?:can only|only)\s+(?:communicate|reply|respond)\s+(?:in|through)\s+text|i\s+(?:cannot|can't|can not|am unable to)\s+(?:speak|talk|send voice notes?|send audio)|i\s+don't\s+have\s+a\s+voice|no voice feature|i wish i could\s+(?:speak|talk|send voice))\b/i;
  const sentences = answer.match(/[^.!?\n]+(?:[.!?]+|$)/g) || [answer];
  const safe = sentences.filter((sentence) => !denial.test(sentence)).join(' ').trim();
  return safe || 'Hey! 😊';
}

/** Send exactly one WhatsApp voice note; never duplicate it with a text reply. */
async function sendVoiceReply(sock, remoteJid, text) {
  const speechLines = String(text || '').split(/\r?\n/);
  if (['..', '...', '....'].includes(speechLines[speechLines.length - 1]?.trim())) speechLines.pop();
  const speechText = speechLines.join('\n').trim();
  const audio = await createVoiceNote(speechText);
  await sock.sendMessage(remoteJid, {
    audio,
    mimetype: 'audio/ogg; codecs=opus',
    ptt: true
  });
}

/** Text is the default; voice mode sends one audio message only. */
export async function sendReplyByMode(sock, remoteJid, text, mode = 'text', { voiceSender = sendVoiceReply, logger = console } = {}) {
  const rawAnswer = String(text || '').trim();
  if (!rawAnswer) return false;
  const answer = mode === 'voice' ? sanitizeVoiceReplyText(rawAnswer) : rawAnswer;
  if (mode !== 'voice') {
    await sock.sendMessage(remoteJid, { text: answer });
    await updatePresence(sock, remoteJid, 'paused', logger);
    return true;
  }
  try {
    await updatePresence(sock, remoteJid, 'recording', logger);
    await voiceSender(sock, remoteJid, answer);
    await updatePresence(sock, remoteJid, 'paused', logger);
    return true;
  } catch (error) {
    await updatePresence(sock, remoteJid, 'paused', logger);
    logger.error('Spi_tech voice reply failed:', error.message);
    return false;
  }
}

/** Adapt owner-command handlers so incoming voice commands receive one voice note. */
export function withReplyMode(sock, remoteJid, mode = 'text', { voiceSender = sendVoiceReply, logger = console } = {}) {
  if (mode !== 'voice') return sock;
  return new Proxy(sock, {
    get(target, property) {
      if (property === 'sendMessage') {
        return async (jid, content, ...args) => {
          if (jid === remoteJid && typeof content?.text === 'string' && !content.audio) {
            return sendReplyByMode(target, jid, content.text, 'voice', { voiceSender, logger });
          }
          return target.sendMessage.call(target, jid, content, ...args);
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

/** Explicit voice requests override the typed-message text default. */
export function resolveReplyMode({ voiceRequested = false, incomingMediaKind = null } = {}) {
  return voiceRequested || incomingMediaKind === 'audio' ? 'voice' : 'text';
}
