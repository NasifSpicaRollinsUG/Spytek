import { queuePhoneActionCommand } from './device-gateway.js';
import { classifyMineOwnerSignal } from './mine-owner-alerts.js';

const CONTACT_REQUEST_PATTERNS = [
  /\b(?:can|could|may|might|need|want|wanna|trying|hope|please)\b.{0,70}\b(?:talk|speak|contact|reach|call|message|meet|find)\b.{0,45}\b(?:spica|the owner|your creator|him)\b/i,
  /\b(?:tell|ask|inform|let)\b.{0,35}\b(?:spica|the owner|your creator|him)\b.{0,55}\b(?:call|message|contact|reach|talk|speak)\b/i,
  /\b(?:spica|the owner|your creator)\b.{0,45}\b(?:available|there|around|free|online|busy)\b/i,
  /\b(?:i need|i want|i have)\b.{0,45}\b(?:speak|talk|word)\b.{0,30}\b(?:spica|him|the owner)\b/i
];

const preview = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 700);
const jidKind = (value) => String(value || '').endsWith('@g.us') ? 'group' : 'private';
const phoneDigits = (value) => {
  let digits = String(value || '').split('@')[0].replace(/\D/g, '');
  if (digits.startsWith('2560')) digits = '256' + digits.slice(4);
  if (digits.startsWith('0') && digits.length === 10) digits = '256' + digits.slice(1);
  return digits;
};
const isOwnerSender = (message) => {
  const expected = phoneDigits(process.env.OWNER_PHONE_NUMBER);
  if (!expected) return false;
  const key = message?.key || {};
  return [key.participant, key.participantAlt, key.senderPn, key.remoteJidAlt, key.remoteJid]
    .some((value) => phoneDigits(value) === expected);
};

export function isOwnerContactRequest(text) {
  const value = String(text || '').trim();
  return Boolean(value && CONTACT_REQUEST_PATTERNS.some((pattern) => pattern.test(value)));
}

export async function notifyOwnerOfContactRequest(sock, message, { text = '', chatType = null } = {}) {
  const ownerJid = sock?.spiTechOwnerChatJid;
  if (!ownerJid || isOwnerSender(message) || !isOwnerContactRequest(text)) return false;
  const source = message?.key?.remoteJid;
  if (!source || source === ownerJid) return false;
  const sender = preview(message?.pushName) || 'Unknown contact';
  const senderJid = message?.key?.participant || source;
  const kind = chatType || jidKind(source);
  const messageText = preview(text) || '[No text preview]';
  const sourceLabel = kind === 'group' ? 'Group chat (' + source + ')' : 'Private chat';
  const notice = 'Someone wants to reach you\n\nFrom: ' + sender + '\nContact: ' + senderJid + '\nWhere: ' + sourceLabel + '\nMessage: ' + messageText + '\n\nYou can reply to them directly or handle it here.';
  try {
    await sock.sendMessage(ownerJid, { text: notice });
    return true;
  } catch (error) {
    console.warn('Owner contact notification could not be delivered:', error?.message || 'send failed');
    return false;
  }
}

export async function notifyOwnerOfPersonalQuestion(sock, message, { text = '', chatType = null, reason = 'No approved vault answer exists' } = {}) {
  const ownerJid = sock?.spiTechOwnerChatJid;
  if (!ownerJid || isOwnerSender(message)) return false;
  const source = message?.key?.remoteJid;
  if (!source || source === ownerJid) return false;
  const sender = preview(message?.pushName) || 'Unknown contact';
  const senderJid = message?.key?.participant || source;
  const kind = chatType || jidKind(source);
  const sourceLabel = kind === 'group' ? 'Group chat (' + source + ')' : 'Private chat';
  const notice = 'Personal question needs your attention\n\nFrom: ' + sender + '\nContact: ' + senderJid + '\nWhere: ' + sourceLabel + '\nQuestion: ' + preview(text) + '\nReason: ' + reason;
  try {
    await sock.sendMessage(ownerJid, { text: notice });
    return true;
  } catch (error) {
    console.warn('Owner personal-question notification could not be delivered:', error?.message || 'send failed');
    return false;
  }
}


const lastOwnerAlertAt = new Map();
const OWNER_ALERT_COOLDOWN_MS = 15 * 60 * 1000;

async function sendOwnerAlert(sock, message, title, body) {
  const ownerJid = sock?.spiTechOwnerChatJid;
  const source = message?.key?.remoteJid;
  if (!source || source === ownerJid || isOwnerSender(message)) return false;
  const cooldownKey = source + ':' + title;
  const now = Date.now();
  if (now - (lastOwnerAlertAt.get(cooldownKey) || 0) < OWNER_ALERT_COOLDOWN_MS) return false;
  lastOwnerAlertAt.set(cooldownKey, now);
  if (lastOwnerAlertAt.size > 500) {
    for (const [key, timestamp] of lastOwnerAlertAt) {
      if (now - timestamp > OWNER_ALERT_COOLDOWN_MS) lastOwnerAlertAt.delete(key);
    }
  }
  let delivered = false;
  if (ownerJid) {
    try {
      await sock.sendMessage(ownerJid, {
        text: title + '\n\n' + body + '\n\nFrom: ' + (preview(message?.pushName) || 'Mine private chat')
      });
      delivered = true;
    } catch (error) {
      console.warn('Owner private-chat alert could not be delivered:', error?.message || 'send failed');
    }
  }
  let appQueued = false;
  try {
    // Only a discreet summary reaches the Android lock screen; never include
    // the vault question, record value, access key, or private message excerpt.
    appQueued = Boolean(await queuePhoneActionCommand('show_notification', title + '||' + body));
  } catch (error) {
    console.warn('Abbie app alert could not be queued:', error?.message || 'queue failed');
  }
  return delivered || appQueued;
}

export async function notifyOwnerOfVaultKeyRequest(sock, message, { vault = 'private vault' } = {}) {
  return sendOwnerAlert(
    sock,
    message,
    'Private vault request',
    'Mine asked for information protected by your ' + String(vault).replace(/[^a-z]/gi, '').slice(0, 24) + ' vault. Access remains protected until the required key is provided.',
  );
}

export async function notifyOwnerOfMineSignal(sock, message, { text = '' } = {}) {
  const signal = classifyMineOwnerSignal(text);
  if (!signal) return false;
  return sendOwnerAlert(sock, message, signal.title, signal.body);
}
