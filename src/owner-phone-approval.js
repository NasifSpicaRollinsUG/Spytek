import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { queuePhoneActionCommand } from './device-gateway.js';

let pool = null;
let schemaReady = null;

function database() {
  if (!process.env.DATABASE_URL) throw new Error('Owner phone approvals require DATABASE_URL.');
  if (!pool) pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  return pool;
}

async function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.query(`
      CREATE TABLE IF NOT EXISTS public.spi_tech_owner_phone_approvals (
        id text PRIMARY KEY,
        requester_jid text NOT NULL,
        requester_name text NOT NULL,
        source_chat_jid text NOT NULL,
        source_kind text NOT NULL CHECK (source_kind IN ('private','group')),
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','expired')),
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        decided_at timestamptz
      )
    `).then(() => db.query(`
      CREATE INDEX IF NOT EXISTS spi_tech_owner_phone_approvals_pending_idx
      ON public.spi_tech_owner_phone_approvals (expires_at) WHERE status = 'pending'
    `)).catch((error) => { schemaReady = null; throw error; });
  }
  return schemaReady;
}

const clean = (value, max = 100) => String(value || '').replace(/[\r\n\0]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const normalizePhone = (value) => {
  let digits = String(value || '').split('@')[0].replace(/\D/g, '');
  if (digits.startsWith('2560')) digits = '256' + digits.slice(4);
  if (digits.startsWith('0') && digits.length === 10) digits = '256' + digits.slice(1);
  return digits;
};

export function isOwnerPhoneNumberRequest(text) {
  const value = String(text || '').trim();
  if (!value || value.length > 1000) return false;
  const asksForNumber = /\b(?:phone|mobile|cell|whatsapp|contact)\s*(?:number|no\.?|details)?\b|\bnumber\b/i.test(value);
  const asksOrRequests = /\b(?:what(?:'s| is)|give|share|send|tell|provide|need|want|can i get|may i have|could i have|do you have)\b/i.test(value);
  const ownerReference = /\b(?:spica|owner|creator|abbie)\b/i.test(value);
  return asksForNumber && (asksOrRequests || ownerReference);
}

export async function requestOwnerPhoneShare(sock, message, { text = '', chatType = null } = {}) {
  if (!isOwnerPhoneNumberRequest(text)) return false;
  const ownerJid = sock?.spiTechOwnerChatJid;
  const sourceChat = message?.key?.remoteJid;
  if (!ownerJid || !sourceChat || sourceChat === ownerJid) return false;
  const sourceKind = chatType || (sourceChat.endsWith('@g.us') ? 'group' : 'private');
  const requesterCandidates = sourceKind === 'group'
    ? [message?.key?.participant, message?.key?.participantAlt, message?.key?.senderPn]
    : [sourceChat];
  const requesterJid = requesterCandidates.find((jid) =>
    typeof jid === 'string' && (jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid'))
  );
  // Do not disclose to group chats or attempt a direct send to an ambiguous identity.
  if (!requesterJid) {
    await sock.sendMessage(sourceChat, { text: 'I can’t share the owner’s phone number from this chat because I cannot verify a private delivery address.' }).catch(() => {});
    return true;
  }
  const configuredPhone = normalizePhone(process.env.OWNER_PHONE_NUMBER);
  if (!configuredPhone) return true;
  const db = database();
  await ensureSchema(db);
  const id = randomBytes(6).toString('hex').toUpperCase();
  const requesterName = clean(message?.pushName, 80) || 'Unknown contact';
  await db.query(`
    INSERT INTO public.spi_tech_owner_phone_approvals
      (id, requester_jid, requester_name, source_chat_jid, source_kind, expires_at)
    VALUES ($1,$2,$3,$4,$5,now() + interval '10 minutes')
  `, [id, requesterJid, requesterName, sourceChat, sourceKind]);
  const requestText = [
    'Phone number sharing approval required',
    '',
    'Requester: ' + requesterName,
    'Chat: ' + (sourceKind === 'group' ? 'Group request (will reply privately)' : 'Private chat'),
    'Request: ' + clean(text, 240),
    '',
    'Reply YES ' + id + ' to share your number once, or NO ' + id + ' to decline.',
    'This request expires in 10 minutes.'
  ].join('\n');
  try {
    await sock.sendMessage(ownerJid, { text: requestText });
  } catch (error) {
    await db.query("UPDATE public.spi_tech_owner_phone_approvals SET status='expired', decided_at=now() WHERE id=$1 AND status='pending'", [id]);
    console.warn('Owner phone approval notice failed:', error?.message || 'send failed');
    return true;
  }
  try {
    await queuePhoneActionCommand('show_notification', 'Phone number request||' + requesterName + ' requests your number. Reply YES ' + id + ' in Abbie private chat.');
  } catch (error) {
    // The WhatsApp approval prompt remains authoritative; notification failure never grants access.
    console.warn('Owner phone approval app notification failed:', error?.message || 'queue failed');
  }
  return true;
}

export async function handleOwnerPhoneApproval(sock, message, { text = '', isAuthenticatedOwner = false } = {}) {
  const value = String(text || '').trim();
  const match = value.match(/^(YES|NO)\s+([A-F0-9]{12})$/i);
  if (!match) return false;
  if (!isAuthenticatedOwner || !sock?.spiTechOwnerChatJid ||
      message?.key?.remoteJid !== sock.spiTechOwnerChatJid) return false;
  const action = match[1].toUpperCase();
  const id = match[2].toUpperCase();
  const db = database();
  await ensureSchema(db);
  const client = await db.connect();
  let approvedRequest = null;
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, requester_jid, requester_name, expires_at
       FROM public.spi_tech_owner_phone_approvals
       WHERE id=$1 AND status='pending' AND expires_at > now()
       FOR UPDATE`,
      [id]
    );
    if (!result.rows[0]) {
      await client.query("UPDATE public.spi_tech_owner_phone_approvals SET status='expired', decided_at=now() WHERE id=$1 AND status='pending' AND expires_at <= now()", [id]);
      await client.query('COMMIT');
      await sock.sendMessage(sock.spiTechOwnerChatJid, { text: 'That approval request is invalid, expired, or already handled. No number was shared.' });
      return true;
    }
    const request = result.rows[0];
    await client.query(
      "UPDATE public.spi_tech_owner_phone_approvals SET status=$2, decided_at=now() WHERE id=$1 AND status='pending'",
      [id, action === 'YES' ? 'approved' : 'declined']
    );
    if (action === 'YES') approvedRequest = request;
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  if (action === 'NO') {
    await sock.sendMessage(sock.spiTechOwnerChatJid, { text: 'Declined. The requester will not receive your number.' });
    return true;
  }
  const phone = normalizePhone(process.env.OWNER_PHONE_NUMBER);
  if (!phone) {
    await sock.sendMessage(sock.spiTechOwnerChatJid, { text: 'Owner phone number is not configured. Nothing was shared.' });
    return true;
  }
  try {
    await sock.sendMessage(approvedRequest.requester_jid, {
      text: 'The owner approved sharing their phone number: +' + phone
    });
    await sock.sendMessage(sock.spiTechOwnerChatJid, { text: 'Approved. Your number was sent privately to ' + clean(approvedRequest.requester_name, 80) + '.' });
  } catch (error) {
    // Approval is consumed before delivery. A failed send cannot be replayed into a second disclosure.
    console.warn('Approved owner phone delivery failed:', error?.message || 'send failed');
    await sock.sendMessage(sock.spiTechOwnerChatJid, { text: 'Approval was recorded, but private delivery failed. The number was not automatically retried.' }).catch(() => {});
  }
  return true;
}
