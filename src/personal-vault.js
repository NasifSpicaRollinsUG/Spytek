import {
  createCipheriv, createDecipheriv, createHmac, hkdfSync,
  randomBytes, scrypt as scryptCallback, timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { notifyOwnerOfPersonalQuestion, notifyOwnerOfVaultKeyRequest } from './owner-inbox.js';

const scrypt = promisify(scryptCallback);
const VAULT_NAMES = Object.freeze(['nursery', 'secondary', 'primary']);
const VAULT_ENV = Object.freeze({
  nursery: 'PERSONAL_VAULT_NURSERY_KEY',
  secondary: 'PERSONAL_VAULT_SECONDARY_KEY',
  primary: 'PERSONAL_VAULT_PRIMARY_KEY'
});
const KEY_PREFIX = 'sv_';
const PENDING_TTL_MS = 5 * 60 * 1000;
const MAX_KEY_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const pendingQuestions = new Map();
const failedAttempts = new Map();
let pool;
let schemaReady;

const normalizeJid = (value) => String(value || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
const normalizeText = (value) => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const uuid = () => randomBytes(16).toString('hex');

function getVaultKeys(vault) {
  const envName = VAULT_ENV[vault];
  if (!envName) throw new Error('Unknown vault.');
  const raw = process.env[envName];
  if (!raw) throw new Error('This vault is not configured.');
  const master = Buffer.from(raw, 'base64');
  if (master.length !== 32) throw new Error(envName + ' must be a base64-encoded 32-byte random key.');
  const derived = Buffer.from(hkdfSync('sha256', master, Buffer.from('spi-tech-personal-vault-v1'), Buffer.from(vault), 64));
  return { encryption: derived.subarray(0, 32), identity: derived.subarray(32, 64) };
}

function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('The persistent database is unavailable.');
  if (!pool) pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  return pool;
}

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = getPool();
      await db.query("CREATE TABLE IF NOT EXISTS public.spi_tech_private_vault_records (id text PRIMARY KEY, vault text NOT NULL CHECK (vault IN ('nursery','secondary','primary')), ciphertext bytea NOT NULL, nonce bytea NOT NULL, auth_tag bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now())");
      await db.query("CREATE TABLE IF NOT EXISTS public.spi_tech_private_vault_keys (id text PRIMARY KEY, vault text NOT NULL CHECK (vault IN ('nursery','secondary','primary')), contact_hash text NOT NULL, salt bytea NOT NULL, key_hash bytea NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (vault, contact_hash))");
      await db.query("CREATE TABLE IF NOT EXISTS public.spi_tech_private_vault_audit (id text PRIMARY KEY, vault text NOT NULL CHECK (vault IN ('nursery','secondary','primary')), actor_hash text NOT NULL, record_hash text NOT NULL, outcome text NOT NULL CHECK (outcome IN ('key_created','key_revoked','record_added','record_removed','access_granted','access_denied')), created_at timestamptz NOT NULL DEFAULT now())");
      await db.query('CREATE INDEX IF NOT EXISTS spi_tech_private_vault_records_vault_idx ON public.spi_tech_private_vault_records (vault)');
      await db.query('CREATE INDEX IF NOT EXISTS spi_tech_private_vault_keys_contact_idx ON public.spi_tech_private_vault_keys (contact_hash, vault)');
      await db.query('CREATE INDEX IF NOT EXISTS spi_tech_private_vault_audit_time_idx ON public.spi_tech_private_vault_audit (created_at DESC)');
      await db.query("CREATE TABLE IF NOT EXISTS public.spi_tech_mine_personal_archive (id text PRIMARY KEY, source_vault text NOT NULL CHECK (source_vault IN ('nursery','secondary','primary')), source_record_id text NOT NULL, ciphertext bytea NOT NULL, nonce bytea NOT NULL, auth_tag bytea NOT NULL, copied_at timestamptz NOT NULL DEFAULT now(), UNIQUE (source_vault, source_record_id))");
      await db.query('CREATE INDEX IF NOT EXISTS spi_tech_mine_personal_archive_copied_idx ON public.spi_tech_mine_personal_archive (copied_at DESC)');
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

function encryptRecord(vault, record) {
  const { encryption } = getVaultKeys(vault);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryption, nonce);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
  return { ciphertext, nonce, authTag: cipher.getAuthTag() };
}

function decryptRecord(vault, row) {
  const { encryption } = getVaultKeys(vault);
  const decipher = createDecipheriv('aes-256-gcm', encryption, row.nonce);
  decipher.setAuthTag(row.auth_tag);
  const plaintext = Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext);
}

function getMinePersonalArchiveKey() {
  const raw = String(process.env.MINE_ARCHIVE_ENCRYPTION_KEY || '').trim();
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) throw new Error('Mine Personal Archive requires the existing MINE_ARCHIVE_ENCRYPTION_KEY (a 32-byte key encoded as 64 hexadecimal characters).');
  // HKDF domain separation keeps the personal archive key independent from
  // the full-chat archive key without requiring another operator-managed secret.
  return Buffer.from(hkdfSync(
    'sha256',
    Buffer.from(raw, 'hex'),
    Buffer.from('spi-tech-mine-archive-key-v1'),
    Buffer.from('personal-information'),
    32
  ));
}
function encryptMinePersonalArchiveRecord(record) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getMinePersonalArchiveKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
  return { ciphertext, nonce, authTag: cipher.getAuthTag() };
}
function decryptMinePersonalArchiveRecord(row) {
  const decipher = createDecipheriv('aes-256-gcm', getMinePersonalArchiveKey(), row.nonce);
  decipher.setAuthTag(row.auth_tag);
  return JSON.parse(Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString('utf8'));
}
function contactHashes(vault, aliases = []) {
  const { identity } = getVaultKeys(vault);
  return [...new Set(aliases.map(normalizeJid).filter(Boolean))]
    .map((jid) => createHmac('sha256', identity).update(jid).digest('hex'));
}

function pendingKey(aliases = []) {
  return aliases.map(normalizeJid).filter(Boolean).sort()[0] || null;
}

async function audit(vault, aliases, recordId, outcome) {
  const { identity } = getVaultKeys(vault);
  const actorHash = createHmac('sha256', identity).update([...aliases].map(normalizeJid).sort().join('|')).digest('hex');
  const recordHash = createHmac('sha256', identity).update(String(recordId || 'none')).digest('hex');
  await getPool().query(
    'INSERT INTO public.spi_tech_private_vault_audit (id, vault, actor_hash, record_hash, outcome) VALUES ($1,$2,$3,$4,$5)',
    [uuid(), vault, actorHash, recordHash, outcome]
  );
}

export function isVaultName(value) {
  return VAULT_NAMES.includes(String(value || '').toLowerCase());
}

export function isVaultKeyMessage(value) {
  return /^sv_[A-Za-z0-9_-]{32}$/.test(String(value || '').trim());
}

export async function addVaultRecord(vault, label, aliases, value, ownerAliases = []) {
  vault = String(vault || '').toLowerCase();
  if (!isVaultName(vault)) throw new Error('Choose nursery, secondary, or primary.');
  const cleanLabel = String(label || '').trim().slice(0, 100);
  const cleanAliases = [...new Set((Array.isArray(aliases) ? aliases : []).map(normalizeText).filter(Boolean))].slice(0, 20);
  const cleanValue = String(value || '').trim();
  if (!cleanLabel || !cleanAliases.length || !cleanValue) throw new Error('A label, at least one matching phrase, and a value are required.');
  if (cleanValue.length > 12000) throw new Error('Vault entries are limited to 12,000 characters.');
  const encrypted = encryptRecord(vault, { label: cleanLabel, aliases: cleanAliases, value: cleanValue });
  const id = uuid();
  await ensureSchema();
  await getPool().query(
    'INSERT INTO public.spi_tech_private_vault_records (id, vault, ciphertext, nonce, auth_tag) VALUES ($1,$2,$3,$4,$5)',
    [id, vault, encrypted.ciphertext, encrypted.nonce, encrypted.authTag]
  );
  await audit(vault, ownerAliases, id, 'record_added');
  return { id, label: cleanLabel };
}

export async function listVaultRecords(vault) {
  vault = String(vault || '').toLowerCase();
  if (!isVaultName(vault)) throw new Error('Choose nursery, secondary, or primary.');
  await ensureSchema();
  const result = await getPool().query(
    'SELECT id, ciphertext, nonce, auth_tag FROM public.spi_tech_private_vault_records WHERE vault = $1 ORDER BY created_at DESC',
    [vault]
  );
  return result.rows.map((row) => ({ id: row.id, label: decryptRecord(vault, row).label }));
}

export async function copyVaultRecordsToMinePersonalArchive() {
  getMinePersonalArchiveKey();
  await ensureSchema();
  const db = getPool();
  let copied = 0, alreadyCopied = 0;
  for (const vault of VAULT_NAMES) {
    const source = await db.query('SELECT id, ciphertext, nonce, auth_tag FROM public.spi_tech_private_vault_records WHERE vault = $1 ORDER BY created_at ASC', [vault]);
    for (const row of source.rows) {
      const record = decryptRecord(vault, row);
      const encrypted = encryptMinePersonalArchiveRecord({ label: record.label, aliases: record.aliases, value: record.value, sourceVault: vault, sourceRecordId: row.id, copiedAt: new Date().toISOString() });
      const inserted = await db.query('INSERT INTO public.spi_tech_mine_personal_archive (id, source_vault, source_record_id, ciphertext, nonce, auth_tag) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (source_vault, source_record_id) DO NOTHING RETURNING id', [uuid(), vault, row.id, encrypted.ciphertext, encrypted.nonce, encrypted.authTag]);
      if (inserted.rowCount) copied += 1; else alreadyCopied += 1;
    }
  }
  return { copied, alreadyCopied, total: copied + alreadyCopied };
}
export async function listMinePersonalArchiveRecords() {
  getMinePersonalArchiveKey();
  await ensureSchema();
  const result = await getPool().query('SELECT id, source_vault, source_record_id, ciphertext, nonce, auth_tag, copied_at FROM public.spi_tech_mine_personal_archive ORDER BY copied_at DESC');
  return result.rows.map(row => ({ id: row.id, sourceVault: row.source_vault, label: decryptMinePersonalArchiveRecord(row).label, copiedAt: row.copied_at }));
}
export async function removeVaultRecord(vault, label, ownerAliases = []) {
  vault = String(vault || '').toLowerCase();
  if (!isVaultName(vault)) throw new Error('Choose nursery, secondary, or primary.');
  await ensureSchema();
  const result = await getPool().query(
    'SELECT id, ciphertext, nonce, auth_tag FROM public.spi_tech_private_vault_records WHERE vault = $1',
    [vault]
  );
  const target = result.rows.find((row) => normalizeText(decryptRecord(vault, row).label) === normalizeText(label));
  if (!target) return false;
  await getPool().query('DELETE FROM public.spi_tech_private_vault_records WHERE id = $1', [target.id]);
  for (const [key, pending] of pendingQuestions) if (pending.recordId === target.id) pendingQuestions.delete(key);
  await audit(vault, ownerAliases, target.id, 'record_removed');
  return true;
}

function globalAccessHash(vault) {
  const { identity } = getVaultKeys(vault);
  return createHmac('sha256', identity).update('spi-tech-global-vault-access').digest('hex');
}

export async function createVaultAccessKey(vault, ownerAliases = [], customPassword = null) {
  vault = String(vault || '').toLowerCase();
  if (!isVaultName(vault)) throw new Error('Choose nursery, secondary, or primary.');
  const supplied = customPassword == null ? '' : String(customPassword).trim();
  if (supplied && (supplied.length < 12 || supplied.length > 128 || Array.from(supplied).some((char) => { const code = char.codePointAt(0); return code < 33 || code > 126; }))) {
    throw new Error('Choose 12–128 printable ASCII characters with no spaces.');
  }
  const scopeHash = globalAccessHash(vault);
  const salt = randomBytes(16);
  const key = supplied || (KEY_PREFIX + randomBytes(24).toString('base64url'));
  const keyHash = await scrypt(key, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // A vault has one shared password. Replacing it revokes every older
    // contact-specific or shared password without changing encrypted records.
    await client.query(
      'UPDATE public.spi_tech_private_vault_keys SET revoked_at = now() WHERE vault = $1 AND revoked_at IS NULL',
      [vault]
    );
    await client.query(
      'INSERT INTO public.spi_tech_private_vault_keys (id, vault, contact_hash, salt, key_hash, revoked_at) VALUES ($1,$2,$3,$4,$5,NULL) ON CONFLICT (vault, contact_hash) DO UPDATE SET id=EXCLUDED.id, salt=EXCLUDED.salt, key_hash=EXCLUDED.key_hash, revoked_at=NULL, created_at=now()',
      [uuid(), vault, scopeHash, salt, keyHash]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  await audit(vault, ownerAliases, 'key', 'key_created');
  return key;
}

export async function revokeVaultAccessKey(vault, ownerAliases = []) {
  vault = String(vault || '').toLowerCase();
  if (!isVaultName(vault)) throw new Error('Choose nursery, secondary, or primary.');
  await ensureSchema();
  const result = await getPool().query(
    'UPDATE public.spi_tech_private_vault_keys SET revoked_at = now() WHERE vault = $1 AND revoked_at IS NULL',
    [vault]
  );
  await audit(vault, ownerAliases, 'key', 'key_revoked');
  return result.rowCount > 0;
}

export function isMineGirlfriendChat(chat, aliases = []) {
  if (String(process.env.MINE_ENABLED || '').toLowerCase() !== 'true') return false;
  const configured = String(process.env.MINE_WHATSAPP_NUMBER || '').replace(/\D/g, '');
  if (!configured) return false;
  return [chat, ...aliases].some((candidate) => {
    const digits = normalizeJid(candidate).replace(/\D/g, '');
    return digits.length >= 7 && digits === configured;
  });
}

async function findMinePersonalArchiveQuestion(question) {
  const normalized = normalizeText(question);
  if (!normalized) return null;
  await ensureSchema();
  const result = await getPool().query(
    'SELECT id, source_vault, source_record_id, ciphertext, nonce, auth_tag FROM public.spi_tech_mine_personal_archive ORDER BY copied_at DESC'
  );
  const paddedQuestion = ' ' + normalized + ' ';
  const matches = result.rows
    .map((row) => ({ row, record: decryptMinePersonalArchiveRecord(row) }))
    .filter(({ record }) => Array.isArray(record.aliases) && record.aliases.some((alias) => paddedQuestion.includes(' ' + alias + ' ')));
  if (matches.length > 1) return { ambiguous: true };
  return matches[0] || null;
}

async function findQuestionRecord(question) {
  const normalized = normalizeText(question);
  if (!normalized) return null;
  await ensureSchema();
  const matches = [];
  for (const vault of VAULT_NAMES) {
    const result = await getPool().query(
      'SELECT id, ciphertext, nonce, auth_tag FROM public.spi_tech_private_vault_records WHERE vault = $1',
      [vault]
    );
    for (const row of result.rows) {
      const record = decryptRecord(vault, row);
      const paddedQuestion = ' ' + normalized + ' ';
      if (record.aliases.some((alias) => paddedQuestion.includes(' ' + alias + ' '))) matches.push({ vault, id: row.id, record });
    }
  }
  if (matches.length > 1) return { ambiguous: true };
  return matches[0] || null;
}

async function verifyKey(vault, submittedKey) {
  // Password possession is the only access credential; the sender's JID is
  // deliberately not part of verification.
  const result = await getPool().query(
    'SELECT salt, key_hash FROM public.spi_tech_private_vault_keys WHERE vault = $1 AND revoked_at IS NULL',
    [vault]
  );
  for (const row of result.rows) {
    const candidate = await scrypt(submittedKey, row.salt, row.key_hash.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    if (candidate.length === row.key_hash.length && timingSafeEqual(candidate, row.key_hash)) return true;
  }
  return false;
}

function clearPending(pending) {
  for (const alias of pending.aliases) pendingQuestions.delete(normalizeJid(alias));
}

export async function handleVaultIncomingMessage(sock, message, { replyJid, aliases = [], text: suppliedText = null } = {}) {
  const chat = message?.key?.remoteJid;
  if (!chat) return false;
  const text = String(suppliedText ?? message?.message?.conversation ?? message?.message?.extendedTextMessage?.text ?? '').trim();
  if (!text || !replyJid) return false;
  if (chat.endsWith('@g.us')) {
    if (isVaultKeyMessage(text) || isOwnerPersonalQuestion(text)) {
      if (isOwnerPersonalQuestion(text)) await notifyOwnerOfPersonalQuestion(sock, message, { text, chatType: 'group', reason: 'The question was asked in a group and was not answered there.' });
      await sock.sendMessage(replyJid, { text: 'I cannot handle personal information or sensitive verification in a group chat. Please continue privately.' });
      return true;
    }
    return false;
  }
  // Mine's allowlisted girlfriend reads only the independent Mine Personal
  // Archive. This path never invokes source-vault password verification.
  if (isMineGirlfriendChat(chat, aliases)) {
    if (!isOwnerPersonalQuestion(text)) return false;
    try {
      const match = await findMinePersonalArchiveQuestion(text);
      if (match && !match.ambiguous) {
        await sock.sendMessage(replyJid, { text: match.record.value });
        return true;
      }
      const reason = match?.ambiguous
        ? 'More than one Mine Personal Archive record matched the question.'
        : 'No matching approved Mine Personal Archive record was found.';
      await notifyOwnerOfPersonalQuestion(sock, message, { text, chatType: 'private', reason });
      await sock.sendMessage(replyJid, {
        text: match?.ambiguous
          ? 'I found more than one possible detail, so I will not guess. Could you phrase the question a little more specifically?'
          : 'I do not have an approved answer to that yet, but I can ask Spica to add the information.'
      });
      return true;
    } catch (error) {
      console.error('Mine Personal Archive lookup failed:', error.message);
      await sock.sendMessage(replyJid, { text: 'I cannot access that saved information right now. Please try again later.' });
      return true;
    }
  }

  const keys = [...new Set([...aliases, chat].map(normalizeJid).filter(Boolean))];
  const primary = pendingKey(keys);
  const lock = primary ? failedAttempts.get(primary) : null;
  if (lock && lock.until > Date.now()) {
    await sock.sendMessage(replyJid, { text: 'I cannot verify another request from this chat yet. Please try again later.' });
    return true;
  }

  const pendingVerification = keys.map((alias) => pendingQuestions.get(alias)).find(Boolean);
  if (pendingVerification || isVaultKeyMessage(text)) {
    if (!pendingVerification || pendingVerification.expiresAt <= Date.now()) {
      if (pendingVerification) clearPending(pendingVerification);
      await sock.sendMessage(replyJid, { text: 'There is no active question waiting for verification. Please ask your question again.' });
      return true;
    }
    clearPending(pendingVerification);
    const valid = await verifyKey(pendingVerification.vault, text).catch(() => false);
    if (!valid) {
      const attempts = (failedAttempts.get(primary)?.count || 0) + 1;
      failedAttempts.set(primary, { count: attempts, until: attempts >= MAX_KEY_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0 });
      await audit(pendingVerification.vault, keys, pendingVerification.recordId, 'access_denied').catch(() => {});
      if (attempts >= MAX_KEY_ATTEMPTS) await notifyOwnerOfPersonalQuestion(sock, message, { text: pendingVerification.question, chatType: 'private', reason: 'Repeated invalid key attempts triggered a temporary lockout.' });
      await sock.sendMessage(replyJid, { text: attempts >= MAX_KEY_ATTEMPTS ? 'Verification is temporarily locked for this chat. Please contact the owner.' : 'That key could not verify this request. The question remains protected.' });
      return true;
    }
    failedAttempts.delete(primary);
    const result = await getPool().query(
      'SELECT id, ciphertext, nonce, auth_tag FROM public.spi_tech_private_vault_records WHERE id = $1 AND vault = $2',
      [pendingVerification.recordId, pendingVerification.vault]
    );
    if (!result.rows[0]) {
      await sock.sendMessage(replyJid, { text: 'That information is no longer available.' });
      return true;
    }
    const record = decryptRecord(pendingVerification.vault, result.rows[0]);
    await audit(pendingVerification.vault, keys, pendingVerification.recordId, 'access_granted');
    await sock.sendMessage(replyJid, { text: record.value });
    return true;
  }

  const previous = keys.map((alias) => pendingQuestions.get(alias)).find(Boolean);
  if (previous) clearPending(previous);
  const allVaultsReady = VAULT_NAMES.every((vault) => {
    try { getVaultKeys(vault); return true; } catch { return false; }
  });
  if (!allVaultsReady && isOwnerPersonalQuestion(text)) {
    await notifyOwnerOfPersonalQuestion(sock, message, { text, chatType: 'private', reason: 'The independent vault encryption keys are not all configured.' });
    await sock.sendMessage(replyJid, { text: 'I do not have an approved answer to that personal question. Please ask Spica directly.' });
    return true;
  }
  const match = await findQuestionRecord(text).catch(() => null);
  if (!match && isOwnerPersonalQuestion(text)) {
    await notifyOwnerOfPersonalQuestion(sock, message, { text, chatType: 'private', reason: 'No matching approved vault record was found.' });
    await sock.sendMessage(replyJid, { text: 'I do not have an approved answer to that personal question. Please ask Spica directly.' });
    return true;
  }
  if (!match) return false;
  if (match.ambiguous) {
    await notifyOwnerOfVaultKeyRequest(sock, message, { vault: 'multiple' });
    await sock.sendMessage(replyJid, { text: 'I cannot safely identify one approved answer to that question. Please ask Spica directly.' });
    return true;
  }
  await notifyOwnerOfVaultKeyRequest(sock, message, { vault: match.vault });
  const pending = { vault: match.vault, recordId: match.id, aliases: keys, question: text, expiresAt: Date.now() + PENDING_TTL_MS };
  for (const alias of keys) pendingQuestions.set(alias, pending);
  await sock.sendMessage(replyJid, {
    text: 'I need a private access key before I can answer that question. Send the key in this chat within 5 minutes. This verification applies only to the question you just asked.'
  });
  return true;
}

export async function closePersonalVaultPool() {
  if (!pool) return;
  const current = pool;
  pool = null;
  schemaReady = null;
  await current.end();
}

export function isOwnerPersonalQuestion(value) {
  const text = String(value || '');
  const personalTopic = /\b(?:name|age|family|mother|father|parent|sibling|brother|sister|hobby|hobbies|favourite|favorite|song|music|artist|movie|film|colour|color|food|interest|interests|like|likes|liked|love|loves|loved|enjoy|enjoys|enjoyed|prefer|prefers|preference|relationship|girlfriend|boyfriend|partner|school|work|job|career|background|birthday|address|location|whereabouts|phone|number|email|contact|social|account|username|plans|dream|goal|personality|friends|friend|live|lives|occupation|profession|vault|secret|private|personal|password|pin|credential|bank|finance|medical|health|identity)\b/i.test(text);
  const namesOwner = /\b(?:nasif|golooba|spica|the owner|your creator|my creator)\b/i.test(text);
  const usesOwnerPronoun = /\b(?:his|her|he|she|him)\b/i.test(text);
  const directMaleReference = /\b(?:his|he|him)\b/i.test(text);
  const relationshipReference = /\b(?:my|your)\s+(?:boyfriend|partner|man|love)\b/i.test(text);
  const asksAboutOwner = /\b(?:tell me about|everything you know about|what do you know about|what can you tell me about|describe|who is|what is|what's|whats|where does|where is|when is|how old|what does|what do|does he|is he|has he|what has he|what(?:\s+\w+){0,3}\s+(?:like|likes|love|loves|enjoy|enjoys|prefer|prefers))\b/i.test(text);
  const asksGeneralQuestion = /\b(?:tell|what|who|where|when|why|how|describe|explain|is|are|was|were|can|could|would|do|does|did|has|have)\b/i.test(text);
  return (namesOwner && (personalTopic || asksAboutOwner)) ||
    (usesOwnerPronoun && (personalTopic || asksAboutOwner)) ||
    (relationshipReference && asksAboutOwner) ||
    (directMaleReference && asksGeneralQuestion);
}


const VAULT_CATEGORIES = Object.freeze({"nursery":["identity","personality","communication","interests","preferences"],"secondary":["family","upbringing","education","career","skills","life-experiences","goals","relationship-history"],"primary":["private-memories","sensitive-context","restricted-information"]});

export function getPersonalVaultCategories() { return VAULT_CATEGORIES; }

export async function handlePersonalVaultOwnerCommand(sock, replyJid, commandText, ownerAliases = []) {
  const input = String(commandText || '').trim();
  if (!/^vault(?:\s|$)/i.test(input)) return false;
  const rest = input.replace(/^vault\s*/i, '');
  const help = 'Personal Vault Manager\n!vault initialize — show the complete category structure\n!vault add <nursery|secondary|primary> | <category> | <aliases separated by commas> | <fact>\n!vault list <vault>\n!vault copy-to-mine — copy all personal records into Mine Personal Archive without removing the originals\n!vault mine-archive list — list copied record labels\n!vault remove <vault> | <exact label>\n!vault password change <vault> | <new-password>\n!vault password generate <vault>\n!vault help';
  try {
    if (!rest || /^help$/i.test(rest)) { await sock.sendMessage(replyJid, { text: help }); return true; }
    if (/^initialize$/i.test(rest)) {
      const lines = Object.entries(VAULT_CATEGORIES).map(([vault, categories]) => vault.toUpperCase() + ':\n' + categories.map((name) => ' • ' + name).join('\n'));
      await sock.sendMessage(replyJid, { text: 'Personal Vault structure\n\n' + lines.join('\n\n') + '\n\nNo existing records were changed. Add facts with !vault add. Nursery is for approved shareable facts; Secondary is private context; Primary is highly restricted.' });
      return true;
    }
    const passwordChange = rest.match(/^password\s+change\s+(nursery|secondary|primary)\s*\|\s*(\S+)$/i);
    if (passwordChange) {
      const [, vault, password] = passwordChange;
      await createVaultAccessKey(vault, ownerAliases, password);
      await sock.sendMessage(replyJid, { text: 'Password changed for ' + vault.toUpperCase() + '. All previous passwords for this vault have been revoked. Keep the new password private. 🔐' });
      return true;
    }
    const passwordGenerate = rest.match(/^password\s+generate\s+(nursery|secondary|primary)$/i);
    if (passwordGenerate) {
      const vault = passwordGenerate[1];
      const password = await createVaultAccessKey(vault, ownerAliases);
      await sock.sendMessage(replyJid, { text: 'New password for ' + vault.toUpperCase() + ':\n' + password + '\n\nAll previous passwords for this vault have been revoked. Save this password securely; it will not be shown again. 🔐' });
      return true;
    }
    if (/^copy-to-mine$/i.test(rest)) {
      const result = await copyVaultRecordsToMinePersonalArchive();
      await sock.sendMessage(replyJid, { text: 'Mine Personal Archive copy complete.\nCopied: ' + result.copied + '\nAlready present: ' + result.alreadyCopied + '\nTotal source records checked: ' + result.total + '\n\nThe original records remain in Abbie Vaults. Both copies are encrypted independently.' });
      return true;
    }
    if (/^mine-archive\s+list$/i.test(rest)) {
      const records = await listMinePersonalArchiveRecords();
      await sock.sendMessage(replyJid, { text: records.length ? 'Mine Personal Archive records:\n' + records.map((r, i) => (i + 1) + '. [' + r.sourceVault.toUpperCase() + '] ' + r.label).join('\n') : 'Mine Personal Archive is empty.' });
      return true;
    }
    const list = rest.match(/^list\s+(nursery|secondary|primary)$/i);
    if (list) {
      const records = await listVaultRecords(list[1]);
      await sock.sendMessage(replyJid, { text: records.length ? list[1].toUpperCase() + ' records:\n' + records.map((r, i) => (i + 1) + '. ' + r.label).join('\n') : list[1].toUpperCase() + ' has no records yet.' });
      return true;
    }
    const add = rest.match(/^add\s+(nursery|secondary|primary)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([\s\S]+)$/i);
    if (add) {
      const [, vault, label, aliases, value] = add;
      const result = await addVaultRecord(vault, label, aliases.split(',').map((x) => x.trim()), value, ownerAliases);
      await sock.sendMessage(replyJid, { text: 'Saved securely in ' + vault.toUpperCase() + ': ' + result.label + ' 🔐' });
      return true;
    }
    const remove = rest.match(/^remove\s+(nursery|secondary|primary)\s*\|\s*(.+)$/i);
    if (remove) {
      const removed = await removeVaultRecord(remove[1], remove[2], ownerAliases);
      await sock.sendMessage(replyJid, { text: removed ? 'Removed ' + remove[2] + ' from ' + remove[1].toUpperCase() + '.' : 'No record with that exact label was found.' });
      return true;
    }
    await sock.sendMessage(replyJid, { text: 'I could not understand that vault command.\n\n' + help });
    return true;
  } catch (error) {
    await sock.sendMessage(replyJid, { text: 'Vault operation could not be completed: ' + error.message });
    return true;
  }
}
