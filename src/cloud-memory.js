import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Pool } from 'pg';

const MAX_PENDING_ROWS = 50000;
const MAX_SEARCH_OBJECTS = 100;
const DAY_MS = 86400000;
let pool = null;
let ready = null;
let lastWarningAt = 0;
let tigrisPausedUntil = 0;
let tigrisPauseReason = '';
const TIGRIS_AUTH_FAILURE_COOLDOWN_MS = 15 * 60 * 1000;
const TIGRIS_SERVER_FAILURE_COOLDOWN_MS = 2 * 60 * 1000;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const mac = (key, value, encoding) => createHmac('sha256', key).update(value).digest(encoding);

export function parseCloudMemoryKey(value = process.env.CLOUD_MEMORY_ENCRYPTION_KEY) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
}

export function encryptCloudMemoryBytes(value, key = parseCloudMemoryKey()) {
  if (!key || key.length !== 32) throw new Error('A 32-byte cloud memory encryption key is required.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(value)), cipher.final()]);
  return Buffer.concat([Buffer.from('STM1'), iv, cipher.getAuthTag(), encrypted]);
}

export function decryptCloudMemoryBytes(value, key = parseCloudMemoryKey()) {
  const input = Buffer.from(value);
  if (!key || key.length !== 32 || input.length < 32 || input.subarray(0, 4).toString() !== 'STM1') {
    throw new Error('A legacy encrypted cloud archive requires its original 32-byte CLOUD_MEMORY_ENCRYPTION_KEY.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, input.subarray(4, 16));
  decipher.setAuthTag(input.subarray(16, 32));
  return Buffer.concat([decipher.update(input.subarray(32)), decipher.final()]);
}

export function extractCloudMemoryText(content = {}) {
  return String(content.conversation || content.extendedTextMessage?.text || content.imageMessage?.caption
    || content.videoMessage?.caption || content.documentMessage?.caption
    || content.buttonsResponseMessage?.selectedDisplayText || content.listResponseMessage?.title
    || content.templateButtonReplyMessage?.selectedDisplayText || '').trim().slice(0, 20000);
}
function unwrap(message) {
  let content = message?.message || {};
  for (let i = 0; i < 6; i += 1) {
    const wrapped = content.ephemeralMessage?.message || content.viewOnceMessage?.message
      || content.viewOnceMessageV2?.message || content.viewOnceMessageV2Extension?.message
      || content.documentWithCaptionMessage?.message || content.deviceSentMessage?.message
      || content.editedMessage?.message;
    if (!wrapped) break;
    content = wrapped;
  }
  return content;
}
function timestamp(value) {
  const seconds = value && typeof value.toNumber === 'function' ? value.toNumber() : Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
}
export function createIncomingMessageArchiveRecord(message = {}) {
  const remote = String(message.key?.remoteJid || '');
  if (!remote || remote.endsWith('@broadcast') || message.statusKind || message.isGroupStatus === true
    || message.message?.groupStatusMessageV2) return null;
  const content = unwrap(message);
  const context = content.extendedTextMessage?.contextInfo || content.imageMessage?.contextInfo || content.videoMessage?.contextInfo || {};
  return {
    direction: 'incoming', scope: remote.endsWith('@g.us') ? 'group' : 'private',
    conversationId: remote,
    senderId: String(message.key?.participant || message.key?.participantPn || remote),
    senderName: String(message.pushName || message.verifiedBizName || '').slice(0, 120),
    messageId: String(message.key?.id || ''), timestamp: timestamp(message.messageTimestamp),
    text: extractCloudMemoryText(content),
    messageType: Object.keys(content).find((key) => key.endsWith('Message')) || 'message',
    quotedMessageId: String(context.stanzaId || ''),
    media: {
      mimeType: String(content.imageMessage?.mimetype || content.videoMessage?.mimetype || content.audioMessage?.mimetype || content.documentMessage?.mimetype || ''),
      fileName: String(content.documentMessage?.fileName || ''),
      fileLength: Number(content.documentMessage?.fileLength || content.videoMessage?.fileLength || content.audioMessage?.fileLength || 0) || 0
    }
  };
}
export function createOutgoingMessageArchiveRecord({ recipient, payload = {}, sent = {}, ownJid = '' } = {}) {
  if (typeof recipient !== 'string' || !recipient || recipient.endsWith('@broadcast')) return null;
  const mediaType = ['image', 'video', 'audio', 'document', 'sticker'].find((key) => payload[key] !== undefined);
  return {
    direction: 'outgoing', scope: recipient.endsWith('@g.us') ? 'group' : 'private',
    conversationId: recipient, senderId: String(ownJid), senderName: 'Spi_tech',
    messageId: String(sent.key?.id || ''), timestamp: new Date().toISOString(),
    text: String(payload.text || payload.caption || '').trim().slice(0, 20000),
    messageType: mediaType || 'text', quotedMessageId: String(payload.contextInfo?.stanzaId || ''),
    media: { mimeType: String(payload.mimetype || ''), fileName: String(payload.fileName || ''), fileLength: Number(payload[mediaType]?.fileLength || 0) || 0 }
  };
}
export function resolveCloudMemoryStorageConfig(env = process.env, requestedProvider = null) {
  const tigrisPresent = ['CLOUD_MEMORY_S3_ACCESS_KEY_ID', 'CLOUD_MEMORY_S3_SECRET_ACCESS_KEY', 'CLOUD_MEMORY_S3_BUCKET', 'CLOUD_MEMORY_S3_ENDPOINT', 'CLOUD_MEMORY_S3_REGION',
    'TIGRIS_ACCESS_KEY_ID', 'TIGRIS_SECRET_ACCESS_KEY', 'TIGRIS_BUCKET', 'TIGRIS_ENDPOINT', 'TIGRIS_REGION']
    .some((name) => String(env[name] || '').trim());
  const explicitProvider = String(env.CLOUD_MEMORY_PROVIDER || '').trim().toLowerCase();
  const provider = requestedProvider || (['r2', 'tigris'].includes(explicitProvider) ? explicitProvider : (tigrisPresent ? 'tigris' : 'r2'));

  if (provider === 'tigris') {
    const access = String(env.CLOUD_MEMORY_S3_ACCESS_KEY_ID || env.TIGRIS_ACCESS_KEY_ID || '').trim();
    const secret = String(env.CLOUD_MEMORY_S3_SECRET_ACCESS_KEY || env.TIGRIS_SECRET_ACCESS_KEY || '').trim();
    const bucket = String(env.CLOUD_MEMORY_S3_BUCKET || env.TIGRIS_BUCKET || 'spytek').trim();
    const endpointText = String(env.CLOUD_MEMORY_S3_ENDPOINT || env.TIGRIS_ENDPOINT || 'https://t3.storage.dev').trim();
    const region = String(env.CLOUD_MEMORY_S3_REGION || env.TIGRIS_REGION || 'auto').trim();
    let endpoint;
    try { endpoint = new URL(endpointText); } catch { return null; }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
        !access || !secret || !/^[a-z0-9][a-z0-9._-]{1,62}$/i.test(bucket) || !region) return null;
    endpoint.pathname = endpoint.pathname.replace(/\/+$/g, '');
    return { provider, access, secret, bucket, endpoint, region,
      prefix: String(env.CLOUD_MEMORY_PREFIX || 'spi-tech-memory-tigris').replace(/^\/+|\/+$/g, '') };
  }

  if (provider === 'r2') {
    const account = String(env.CLOUDFLARE_R2_ACCOUNT_ID || env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    const access = String(env.CLOUDFLARE_R2_ACCESS_KEY_ID || '').trim();
    const secret = String(env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '').trim();
    const bucket = String(env.CLOUDFLARE_R2_BUCKET || '').trim();
    if (!/^[a-f0-9]{32}$/i.test(account) || !access || !secret || !/^[a-z0-9][a-z0-9._-]{1,62}$/i.test(bucket)) return null;
    return { provider, access, secret, bucket, endpoint: new URL('https://' + account + '.r2.cloudflarestorage.com'),
      region: 'auto',
      prefix: String(env.CLOUD_MEMORY_PREFIX || 'spi-tech-memory').replace(/^\/+|\/+$/g, '') };
  }
  return null;
}
function config() { return resolveCloudMemoryStorageConfig(); }
export function isCloudMemoryConfigured() { return Boolean(config() && process.env.DATABASE_URL); }
function db() {
  if (!process.env.DATABASE_URL) throw new Error('Cloud memory requires DATABASE_URL.');
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  return pool;
}
async function ensure() {
  if (!ready) ready = (async () => {
    const p = db();
    await p.query("CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_pending (id text PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('group','private')), conversation_hash text NOT NULL, message_at timestamptz NOT NULL, ciphertext bytea, payload jsonb, size_bytes bigint NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','claimed')), claimed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())");
    await p.query('ALTER TABLE public.spi_tech_cloud_memory_pending ADD COLUMN IF NOT EXISTS payload jsonb');
    await p.query('ALTER TABLE public.spi_tech_cloud_memory_pending ALTER COLUMN ciphertext DROP NOT NULL');
    await p.query('CREATE INDEX IF NOT EXISTS spi_tech_cloud_memory_pending_order_idx ON public.spi_tech_cloud_memory_pending (status, created_at)');
    await p.query("CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_objects (object_key text PRIMARY KEY, scope text NOT NULL, conversation_hash text NOT NULL, day_key date NOT NULL, message_count integer NOT NULL, min_message_at timestamptz NOT NULL, max_message_at timestamptz NOT NULL, compressed_bytes bigint NOT NULL, storage_provider text NOT NULL DEFAULT 'r2', created_at timestamptz NOT NULL DEFAULT now())");
    await p.query("ALTER TABLE public.spi_tech_cloud_memory_objects ADD COLUMN IF NOT EXISTS storage_provider text NOT NULL DEFAULT 'r2'");
    await p.query("ALTER TABLE public.spi_tech_cloud_memory_objects ADD COLUMN IF NOT EXISTS search_terms text[] NOT NULL DEFAULT '{}'");
    await p.query('CREATE INDEX IF NOT EXISTS spi_tech_cloud_memory_objects_search_terms_idx ON public.spi_tech_cloud_memory_objects USING GIN (search_terms)');
    await p.query('CREATE INDEX IF NOT EXISTS spi_tech_cloud_memory_objects_lookup_idx ON public.spi_tech_cloud_memory_objects (conversation_hash, day_key DESC)');
    await p.query("CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_usage (month_key date NOT NULL, operation text NOT NULL CHECK (operation IN ('put','get')), used integer NOT NULL DEFAULT 0, PRIMARY KEY (month_key, operation))");
  })().catch((error) => { ready = null; throw error; });
  await ready;
  return db();
}
function awsEncode(value) { return encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
export const TIGRIS_FREE_TIER = Object.freeze({
  storageBytes: 5 * 1024 ** 3,
  classARequests: 10000,
  classBRequests: 100000,
  archiveSafetyBytes: 3.5 * 1024 ** 3,
  classASafetyLimit: 8000,
  classBSafetyLimit: 80000
});

export function getCloudMemoryArchiveLimitBytes(env = process.env, provider = null) {
  const selected = provider || String(env.CLOUD_MEMORY_PROVIDER || '').trim().toLowerCase();
  const maximum = selected === 'tigris' ? TIGRIS_FREE_TIER.archiveSafetyBytes : 4500000000;
  const configured = Number(env.CLOUD_MEMORY_MAX_ARCHIVE_BYTES);
  if (!Number.isFinite(configured) || configured <= 0) return maximum;
  return Math.min(maximum, Math.max(1024 * 1024, configured));
}

async function reserveTigrisOperation(operation) {
  const ceiling = operation === 'put' ? TIGRIS_FREE_TIER.classASafetyLimit : TIGRIS_FREE_TIER.classBSafetyLimit;
  const result = await db().query(
    "INSERT INTO public.spi_tech_cloud_memory_usage (month_key,operation,used) VALUES (date_trunc('month',now())::date,$1,1) ON CONFLICT (month_key,operation) DO UPDATE SET used=public.spi_tech_cloud_memory_usage.used+1 WHERE public.spi_tech_cloud_memory_usage.used < $2 RETURNING used",
    [operation, ceiling]
  );
  if (!result.rowCount) throw new Error('Tigris monthly ' + operation.toUpperCase() + ' safety limit reached; cloud-memory requests are paused to avoid paid usage.');
}
async function objectStorage(method, key, body = null, requestedProvider = null) {
  const c = requestedProvider ? resolveCloudMemoryStorageConfig(process.env, requestedProvider) : config();
  if (!c) throw new Error('Cloud memory storage credentials are not configured for ' + (requestedProvider || 'the active provider') + '.');
  if (c.provider === 'tigris' && Date.now() < tigrisPausedUntil) {
    throw new Error('Tigris storage is temporarily paused after a previous provider error: ' + (tigrisPauseReason || 'retry cooldown active'));
  }
  if (c.provider === 'tigris') await reserveTigrisOperation(method === 'PUT' ? 'put' : 'get');
  const basePath = c.endpoint.pathname.replace(/\/+$/g, '');
  const uri = basePath + '/' + awsEncode(c.bucket) + '/' + key.split('/').map(awsEncode).join('/');
  const host = c.endpoint.host;
  const payload = body ? Buffer.from(body) : Buffer.alloc(0);
  const payloadHash = hash(payload);
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = date.slice(0, 8);
  const signed = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = 'host:' + host + '\nx-amz-content-sha256:' + payloadHash + '\nx-amz-date:' + date + '\n';
  const canonical = method + '\n' + uri + '\n\n' + canonicalHeaders + '\n' + signed + '\n' + payloadHash;
  const scope = day + '/' + c.region + '/s3/aws4_request';
  const toSign = 'AWS4-HMAC-SHA256\n' + date + '\n' + scope + '\n' + hash(canonical);
  const kDate = mac(Buffer.from('AWS4' + c.secret), day);
  const kRegion = mac(kDate, c.region);
  const kService = mac(kRegion, 's3');
  const kSigning = mac(kService, 'aws4_request');
  const signature = mac(kSigning, toSign, 'hex');
  const authorization = 'AWS4-HMAC-SHA256 Credential=' + c.access + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + signature;
  const url = c.endpoint.origin + uri;
  let response;
  try {
    response = await fetch(url, {
      method, headers: { 'x-amz-date': date, 'x-amz-content-sha256': payloadHash, authorization, ...(method === 'PUT' ? { 'content-type': 'application/octet-stream' } : {}) },
      body: method === 'PUT' ? payload : undefined, signal: AbortSignal.timeout(30000)
    });
  } catch (error) {
    if (c.provider === 'tigris') {
      tigrisPausedUntil = Date.now() + TIGRIS_SERVER_FAILURE_COOLDOWN_MS;
      tigrisPauseReason = error?.name === 'TimeoutError' ? 'Request timed out' : (error?.message || 'Network error');
    }
    throw error;
  }
  if (!response.ok) {
    const responseText = await response.text().catch(() => '');
    const code = responseText.match(new RegExp('<Code>([^<]+)</Code>', 'i'))?.[1] || '';
    const message = responseText.match(new RegExp('<Message>([^<]+)</Message>', 'i'))?.[1] || '';
    const detail = [code, message].filter(Boolean).join(': ') || responseText.slice(0, 240);
    if (c.provider === 'tigris' && (response.status === 401 || response.status === 403)) {
      tigrisPausedUntil = Date.now() + TIGRIS_AUTH_FAILURE_COOLDOWN_MS;
      tigrisPauseReason = detail || ('HTTP ' + response.status);
    } else if (c.provider === 'tigris' && response.status >= 500) {
      tigrisPausedUntil = Date.now() + TIGRIS_SERVER_FAILURE_COOLDOWN_MS;
      tigrisPauseReason = detail || ('HTTP ' + response.status);
    }
    throw new Error(c.provider.toUpperCase() + ' ' + method + ' failed (HTTP ' + response.status + '): ' + detail);
  }
  if (c.provider === 'tigris') {
    tigrisPausedUntil = 0;
    tigrisPauseReason = '';
  }
  return method === 'GET' ? Buffer.from(await response.arrayBuffer()) : true;
}
let recallReady = null;
async function ensureRecall(p) {
  if (!recallReady) {
    recallReady = (async () => {
      await p.query("CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_recall (id text PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('group','private')), conversation_hash text NOT NULL, message_at timestamptz NOT NULL, terms text[] NOT NULL DEFAULT '{}', ciphertext bytea, payload jsonb, created_at timestamptz NOT NULL DEFAULT now())");
      await p.query('ALTER TABLE public.spi_tech_cloud_memory_recall ADD COLUMN IF NOT EXISTS payload jsonb');
      await p.query('ALTER TABLE public.spi_tech_cloud_memory_recall ALTER COLUMN ciphertext DROP NOT NULL');
      await p.query('CREATE INDEX IF NOT EXISTS spi_tech_cloud_memory_recall_conversation_idx ON public.spi_tech_cloud_memory_recall (conversation_hash, message_at DESC)');
      await p.query('CREATE INDEX IF NOT EXISTS spi_tech_cloud_memory_recall_terms_idx ON public.spi_tech_cloud_memory_recall USING GIN (terms)');
    })().catch((error) => { recallReady = null; throw error; });
  }
  await recallReady;
}
export function createCloudMemoryRecallTerms(value, key = null) {
  return [...new Set(String(value || '').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])]
    .slice(0, 80)
    .map((term) => key && key.length === 32 ? mac(key, term, 'hex') : hash(term));
}
export function isCloudMemoryQueueAvailable(env = process.env) {
  return Boolean(env.DATABASE_URL);
}

export async function queueCloudMemoryMessage(record) {
  if (!record || !['group', 'private'].includes(record.scope) || !record.conversationId || !isCloudMemoryQueueAvailable()) return false;
  if (record.scope === 'private' && process.env.CLOUD_MEMORY_ARCHIVE_PRIVATE === 'false' && record.archiveCategory !== 'autonomous_journal') return false;
  const p = await ensure();
  const conversationHash = hash(String(record.conversationId).toLowerCase());
  const identity = record.messageId || [record.timestamp, record.senderId, record.text].join('|');
  const id = hash([record.scope, conversationHash, identity, record.direction].join('\n'));
  const count = await p.query('SELECT COUNT(*)::int AS count FROM public.spi_tech_cloud_memory_pending');
  if (Number(count.rows[0]?.count || 0) >= MAX_PENDING_ROWS) {
    if (Date.now() - lastWarningAt > 60000) {
      lastWarningAt = Date.now();
      console.error('Cloud memory pending queue reached its safety ceiling; inspect object-storage connectivity and pending records.');
    }
    return false;
  }
  const payload = { ...record, archiveId: id };
  const payloadBytes = Buffer.from(JSON.stringify(payload));
  await p.query('INSERT INTO public.spi_tech_cloud_memory_pending (id,scope,conversation_hash,message_at,payload,size_bytes) VALUES ($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT (id) DO NOTHING', [id, record.scope, conversationHash, record.timestamp, JSON.stringify(payload), payloadBytes.length]);
  // A small PostgreSQL recall index serves recent context quickly.
  // The private object-storage bucket holds the permanent archive.
  if (record.scope === 'private') {
    try {
      await ensureRecall(p);
      const recallTerms = createCloudMemoryRecallTerms(record.text);
      await p.query(
        'INSERT INTO public.spi_tech_cloud_memory_recall (id,scope,conversation_hash,message_at,terms,payload) VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (id) DO NOTHING',
        [id, record.scope, conversationHash, record.timestamp, recallTerms, JSON.stringify(payload)]
      );
    } catch (error) {
      console.warn('Fast-recall indexing failed; permanent cloud archiving continues:', error.message);
    }
  }
  return true;
}
const dayKey = (value) => new Date(value).toISOString().slice(0, 10);
async function uploadBatch(rows, c) {
  const records = rows.map((row) => row.payload).filter(Boolean);
  const searchTerms = [...new Set(records.flatMap((record) => createCloudMemoryRecallTerms([record.text, record.senderName, record.messageType].join(' '))))].slice(0, 500);
  const compressed = gzipSync(Buffer.from(records.map((item) => JSON.stringify(item)).join('\n') + '\n'));
  const batchId = hash(rows.map((row) => row.id).sort().join('\n')).slice(0, 32);
  const first = rows[0];
  const maxArchiveBytes = getCloudMemoryArchiveLimitBytes(process.env, c.provider);
  const objectKey = c.prefix + '/v1/' + first.scope + '/' + first.conversation_hash + '/' + dayKey(first.message_at) + '/' + batchId + '.jsonl.gz';
  const min = rows.reduce((v, row) => new Date(row.message_at) < v ? new Date(row.message_at) : v, new Date(first.message_at));
  const max = rows.reduce((v, row) => new Date(row.message_at) > v ? new Date(row.message_at) : v, new Date(first.message_at));
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('spi-tech-cloud-memory-storage-cap'))");
    const stored = await client.query('SELECT COALESCE(SUM(compressed_bytes),0)::bigint AS bytes FROM public.spi_tech_cloud_memory_objects WHERE storage_provider=$1', [c.provider]);
    if (Number(stored.rows[0]?.bytes || 0) + compressed.length > maxArchiveBytes) {
      throw new Error('Configured cloud archive safety cap reached; uploads are paused to protect the free storage allowance.');
    }
    await objectStorage('PUT', objectKey, compressed, c.provider);
    await client.query('INSERT INTO public.spi_tech_cloud_memory_objects (object_key,scope,conversation_hash,day_key,message_count,min_message_at,max_message_at,compressed_bytes,storage_provider,search_terms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (object_key) DO UPDATE SET message_count=EXCLUDED.message_count,min_message_at=EXCLUDED.min_message_at,max_message_at=EXCLUDED.max_message_at,compressed_bytes=EXCLUDED.compressed_bytes,storage_provider=EXCLUDED.storage_provider,search_terms=EXCLUDED.search_terms', [objectKey, first.scope, first.conversation_hash, dayKey(first.message_at), rows.length, min.toISOString(), max.toISOString(), compressed.length, c.provider, searchTerms]);
    await client.query('DELETE FROM public.spi_tech_cloud_memory_pending WHERE id = ANY($1::text[])', [rows.map((row) => row.id)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
export async function flushCloudMemoryArchive({ limit = 200 } = {}) {
  const c = config();
  if (!c || !process.env.DATABASE_URL) return 0;
  // Stop repeated billable requests while Tigris credentials or availability
  // are failing. A restart after correcting credentials clears this circuit. 
  if (c.provider === 'tigris' && Date.now() < tigrisPausedUntil) return 0;
  const p = await ensure();
  const claim = await p.query("WITH selected AS (SELECT id FROM public.spi_tech_cloud_memory_pending WHERE payload IS NOT NULL AND (status='pending' OR (status='claimed' AND claimed_at < now() - interval '10 minutes')) ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED) UPDATE public.spi_tech_cloud_memory_pending q SET status='claimed',claimed_at=now() FROM selected WHERE q.id=selected.id RETURNING q.id,q.scope,q.conversation_hash,q.message_at,q.payload", [Math.max(1, Math.min(1000, Number(limit) || 200))]);
  const groups = new Map();
  for (const row of claim.rows) {
    const k = row.scope + '|' + row.conversation_hash + '|' + dayKey(row.message_at);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  let uploaded = 0;
  for (const rows of groups.values()) {
    try { await uploadBatch(rows, c); uploaded += rows.length; }
    catch (error) {
      await p.query("UPDATE public.spi_tech_cloud_memory_pending SET status='pending',claimed_at=NULL WHERE id=ANY($1::text[])", [rows.map((row) => row.id)]).catch(() => {});
      console.warn('Cloud memory upload failed; records remain queued:', error.message);
    }
  }
  return uploaded;
}
export function getCloudMemoryConfigurationStatus(env = process.env) {
  const requested = String(env.CLOUD_MEMORY_PROVIDER || '').trim().toLowerCase();
  const hasLegacyS3 = ['CLOUD_MEMORY_S3_ACCESS_KEY_ID', 'CLOUD_MEMORY_S3_SECRET_ACCESS_KEY', 'CLOUD_MEMORY_S3_BUCKET',
    'CLOUD_MEMORY_S3_ENDPOINT', 'CLOUD_MEMORY_S3_REGION', 'TIGRIS_ACCESS_KEY_ID', 'TIGRIS_SECRET_ACCESS_KEY',
    'TIGRIS_BUCKET', 'TIGRIS_ENDPOINT', 'TIGRIS_REGION'].some((name) => String(env[name] || '').trim());
  const selectedProvider = ['r2', 'tigris'].includes(requested) ? requested : (hasLegacyS3 ? 'tigris' : 'r2');
  const resolved = resolveCloudMemoryStorageConfig(env, selectedProvider);
  const required = selectedProvider === 'tigris'
    ? ['CLOUD_MEMORY_S3_ACCESS_KEY_ID or TIGRIS_ACCESS_KEY_ID', 'CLOUD_MEMORY_S3_SECRET_ACCESS_KEY or TIGRIS_SECRET_ACCESS_KEY', 'CLOUD_MEMORY_S3_BUCKET or TIGRIS_BUCKET']
    : ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_BUCKET'];
  const present = (name) => {
    if (name.includes(' or ')) return name.split(' or ').some((part) => String(env[part] || '').trim());
    return Boolean(String(env[name] || '').trim());
  };
  const missing = required.filter((name) => !present(name));
  if (!env.DATABASE_URL) missing.push('DATABASE_URL');
  return { configured: Boolean(resolved && env.DATABASE_URL), provider: selectedProvider, missing };
}

export async function getCloudMemoryStatus() {
  const configuration = getCloudMemoryConfigurationStatus();
  const archiveLimitBytes = getCloudMemoryArchiveLimitBytes(process.env, configuration.provider);
  const base = {
    configured: configuration.configured,
    enabled: configuration.configured,
    provider: configuration.provider,
    missing: configuration.missing,
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    queueAvailable: isCloudMemoryQueueAvailable(),
    pendingMessages: 0,
    pendingBytes: 0,
    archivedMessages: 0,
    archivedBytes: 0,
    archiveObjects: 0,
    archiveLimitBytes,
    archiveUsagePercent: 0,
    storageProviders: [],
    providerArchiveBytes: 0,
    storagePaused: configuration.provider === 'tigris' && Date.now() < tigrisPausedUntil,
    storagePauseReason: configuration.provider === 'tigris' && Date.now() < tigrisPausedUntil ? tigrisPauseReason : null,
    storageRetryAt: configuration.provider === 'tigris' && Date.now() < tigrisPausedUntil ? new Date(tigrisPausedUntil).toISOString() : null,
    tigrisFreeTier: configuration.provider === 'tigris' ? {
      storageAllowanceBytes: TIGRIS_FREE_TIER.storageBytes,
      archiveSafetyBytes: archiveLimitBytes,
      classAAllowance: TIGRIS_FREE_TIER.classARequests,
      classBAllowance: TIGRIS_FREE_TIER.classBRequests,
      classAReserved: 0,
      classBReserved: 0
    } : null,
    archivePrivateChats: process.env.CLOUD_MEMORY_ARCHIVE_PRIVATE !== 'false'
  };
  if (!process.env.DATABASE_URL) return base;

  const p = await ensure();
  const [totals, providers, usage] = await Promise.all([
    p.query('SELECT (SELECT COUNT(*)::int FROM public.spi_tech_cloud_memory_pending) AS pending,(SELECT COALESCE(SUM(size_bytes),0)::bigint FROM public.spi_tech_cloud_memory_pending) AS pending_bytes,(SELECT COALESCE(SUM(message_count),0)::bigint FROM public.spi_tech_cloud_memory_objects) AS messages,(SELECT COALESCE(SUM(compressed_bytes),0)::bigint FROM public.spi_tech_cloud_memory_objects) AS bytes,(SELECT COUNT(*)::int FROM public.spi_tech_cloud_memory_objects) AS objects'),
    p.query('SELECT storage_provider,COUNT(*)::int AS objects,COALESCE(SUM(message_count),0)::bigint AS messages,COALESCE(SUM(compressed_bytes),0)::bigint AS bytes FROM public.spi_tech_cloud_memory_objects GROUP BY storage_provider ORDER BY storage_provider'),
    p.query("SELECT operation,used FROM public.spi_tech_cloud_memory_usage WHERE month_key=date_trunc('month',now())::date")
  ]);
  const row = totals.rows[0] || {};
  const archivedBytes = Number(row.bytes || 0);
  const providersSummary = providers.rows.map((item) => ({
    provider: String(item.storage_provider || 'unknown'),
    objects: Number(item.objects || 0),
    messages: Number(item.messages || 0),
    bytes: Number(item.bytes || 0)
  }));
  const activeProviderSummary = providersSummary.find((item) => item.provider === configuration.provider);
  const providerArchiveBytes = activeProviderSummary?.bytes || 0;
  const providerArchiveMessages = activeProviderSummary?.messages || 0;
  const providerArchiveObjects = activeProviderSummary?.objects || 0;
  const requestUsage = Object.fromEntries(usage.rows.map((item) => [item.operation, Number(item.used || 0)]));
  return {
    ...base,
    pendingMessages: Number(row.pending || 0),
    pendingBytes: Number(row.pending_bytes || 0),
    archivedMessages: Number(row.messages || 0),
    archivedBytes,
    archiveObjects: Number(row.objects || 0),
    providerArchiveBytes,
    providerArchiveMessages,
    providerArchiveObjects,
    archiveUsagePercent: Math.min(100, Math.round((providerArchiveBytes / archiveLimitBytes) * 10000) / 100),
    storageProviders: providersSummary,
    tigrisFreeTier: configuration.provider === 'tigris' ? {
      ...base.tigrisFreeTier,
      classAReserved: requestUsage.put || 0,
      classBReserved: requestUsage.get || 0
    } : null
  };
}
export function sortCloudMemoryRecords(matches = [], order = 'relevance') {
  const copy = [...matches];
  if (order === 'oldest') return copy.sort((a, b) => new Date(a.record.timestamp) - new Date(b.record.timestamp));
  if (order === 'newest') return copy.sort((a, b) => new Date(b.record.timestamp) - new Date(a.record.timestamp));
  return copy.sort((a, b) => b.score - a.score || new Date(b.record.timestamp) - new Date(a.record.timestamp));
}

export function expandCloudMemoryMatches({ candidates = [], matches = [], limit = 8, neighbours = 2, windowMs = 10 * 60 * 1000 } = {}) {
  const unique = new Map();
  for (const item of candidates) {
    const record = item?.record;
    if (!record) continue;
    const key = String(record.archiveId || [record.messageId, record.direction, record.timestamp, record.senderId].join('|'));
    if (!unique.has(key)) unique.set(key, item);
  }
  const orderedCandidates = [...unique.values()].sort((a, b) => new Date(a.record.timestamp) - new Date(b.record.timestamp));
  const rankedMatches = sortCloudMemoryRecords(matches, 'relevance').slice(0, Math.max(1, Math.min(20, Number(limit) || 8)));
  const selected = new Map();
  for (const match of rankedMatches) {
    const anchor = match.record;
    const anchorTime = new Date(anchor.timestamp).getTime();
    const index = orderedCandidates.findIndex((item) =>
      (item.record.archiveId && item.record.archiveId === anchor.archiveId) ||
      (item.record.messageId === anchor.messageId && item.record.direction === anchor.direction && item.record.timestamp === anchor.timestamp)
    );
    if (index < 0) continue;
    selected.set(String(anchor.archiveId || [anchor.messageId, anchor.direction, anchor.timestamp].join('|')), match);
    for (let offset = 1; offset <= Math.max(0, Math.min(3, Number(neighbours) || 0)); offset += 1) {
      for (const adjacentIndex of [index - offset, index + offset]) {
        const adjacent = orderedCandidates[adjacentIndex];
        if (!adjacent) continue;
        const delta = Math.abs(new Date(adjacent.record.timestamp).getTime() - anchorTime);
        if (!Number.isFinite(delta) || delta > windowMs) continue;
        const key = String(adjacent.record.archiveId || [adjacent.record.messageId, adjacent.record.direction, adjacent.record.timestamp].join('|'));
        selected.set(key, adjacent);
      }
    }
  }
  return [...selected.values()]
    .sort((a, b) => new Date(a.record.timestamp) - new Date(b.record.timestamp))
    .slice(0, Math.max(1, Math.min(40, Number(limit) * 5 || 40)))
    .map((item) => item.record);
}

export async function searchCloudMemoryMessages({
  conversationId, query = '', from = null, to = null, limit = 20, order = 'relevance', direction = null, senderId = null, budget = 'standard'
} = {}) {
  const c = config();
  if (!c) throw new Error('Cloud memory is not configured.');
  if (typeof conversationId !== 'string' || !conversationId.trim() || conversationId.length > 180) throw new Error('A valid conversation ID is required.');
  if (!['relevance', 'oldest', 'newest'].includes(order)) throw new Error('Invalid cloud-memory search order.');
  if (!['standard', 'contextual'].includes(budget)) throw new Error('Invalid cloud-memory search budget.');
  if (direction !== null && !['incoming', 'outgoing'].includes(direction)) throw new Error('Invalid cloud-memory direction filter.');
  if (senderId !== null && (typeof senderId !== 'string' || !senderId.trim() || senderId.length > 180)) throw new Error('Invalid cloud-memory sender filter.');
  const p = await ensure();
  const conversationHash = hash(conversationId.toLowerCase());
  const start = from ? new Date(from) : new Date(0);
  const end = to ? new Date(to) : new Date(Date.now() + DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) throw new Error('Invalid archive date range.');
  const stopwords = new Set(['what','when','where','who','why','how','did','does','do','is','are','was','were','the','a','an','and','or','to','of','in','on','at','for','with','that','this','we','you','i','my','me','please','can','could','would','first','earliest','last','latest','time','message','sent','send']);
  const terms = String(query || '').toLowerCase().split(/\s+/).map((word) => word.replace(/[^\p{L}\p{N}]/gu, '')).filter((word) => word.length > 1 && !stopwords.has(word)).slice(0, 12);
  const legacyCutoff = new Date(Date.now() - 365 * DAY_MS);
  const objectOrder = order === 'oldest' ? 'min_message_at ASC' : order === 'newest' ? 'max_message_at DESC' : '(search_terms && $2::text[]) DESC, day_key DESC';
  const objectLimit = budget === 'contextual' ? 4 : MAX_SEARCH_OBJECTS;
  const objects = await p.query(
    "SELECT object_key,storage_provider FROM public.spi_tech_cloud_memory_objects WHERE conversation_hash=$1 AND max_message_at >= $3 AND min_message_at < $4 AND (cardinality($2::text[]) = 0 OR (search_terms && $2::text[]) OR (search_terms='{}'::text[] AND max_message_at >= $5)) ORDER BY " + objectOrder + ' LIMIT $6',
    [conversationHash, createCloudMemoryRecallTerms(terms.join(' ')), start.toISOString(), end.toISOString(), legacyCutoff.toISOString(), objectLimit]
  );
  const matches = [];
  const candidates = [];
  const pending = await p.query(
    'SELECT payload FROM public.spi_tech_cloud_memory_pending WHERE payload IS NOT NULL AND conversation_hash=$1 AND message_at >= $2 AND message_at < $3 ORDER BY message_at ' + (order === 'oldest' ? 'ASC' : 'DESC') + ' LIMIT $4',
    [conversationHash, start.toISOString(), end.toISOString(), budget === 'contextual' ? 250 : 5000]
  );
  const consider = (record) => {
    if (!record || !['private', 'group'].includes(record.scope)) return;
    if (String(record.conversationId || '').toLowerCase() !== conversationId.toLowerCase()) return;
    if (direction && record.direction !== direction) return;
    if (senderId && record.senderId !== senderId) return;
    const searchable = [record.text, record.senderName, record.senderId, record.messageType].join(' ').toLowerCase();
    const score = terms.filter((term) => searchable.includes(term)).length;
    const item = { record, score };
    candidates.push(item);
    if (order !== 'relevance' || !terms.length || score > 0) matches.push(item);
  };
  for (const row of pending.rows) {
    try { consider(row.payload); }
    catch (error) { console.warn('A pending cloud-memory record is unreadable during recall:', error.message); }
  }
  for (const item of objects.rows) {
    const downloaded = await objectStorage('GET', item.object_key, null, item.storage_provider || 'r2');
    let compressed = downloaded;
    if (downloaded.subarray(0, 4).toString() === 'STM1') {
      try {
        compressed = decryptCloudMemoryBytes(downloaded);
      } catch (error) {
        console.warn('A legacy encrypted cloud archive object is preserved but cannot be read; restore its original encryption key to enable recall:', error.message);
        continue;
      }
    }
    for (const line of gunzipSync(compressed).toString('utf8').split('\n')) {
      if (!line) continue;
      try { consider(JSON.parse(line)); }
      catch (error) { console.warn('A cloud archive record could not be parsed:', error.message); }
    }
  }
  if (order === 'relevance' && terms.length) return expandCloudMemoryMatches({ candidates, matches, limit });
  const ordered = sortCloudMemoryRecords(matches, order);
  const selected = ordered.slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
  return (order === 'relevance' ? selected.reverse() : selected).map((item) => item.record);
}

const FAST_RECALL_MAX_ROWS = 25000;
let lastRecallCleanupAt = 0;

/**
 * Return a bounded, recent/relevant context slice.
 * This is a rebuildable speed layer; the permanent object archive is untouched.
 * Conversation hashes prevent cross-chat retrieval and terms are HMACed so the
 * database index does not reveal plaintext search words.
 */
export async function getFastCloudMemoryContext({ conversationId, query = '', limit = 8 } = {}) {
  const c = config();
  if (!c || typeof conversationId !== 'string' || !conversationId.trim() || conversationId.length > 180) return '';
  const p = await ensure();
  await ensureRecall(p);
  const conversationHash = hash(conversationId.toLowerCase());
  const terms = createCloudMemoryRecallTerms(query, null)
    .slice(0, 12);
  const rows = await p.query(
    "SELECT payload, message_at, (terms && $2::text[]) AS matched FROM public.spi_tech_cloud_memory_recall WHERE payload IS NOT NULL AND conversation_hash=$1 AND scope='private' AND message_at >= now() - interval '30 days' AND (terms && $2::text[] OR message_at >= now() - interval '24 hours') ORDER BY (terms && $2::text[]) DESC, message_at DESC LIMIT $3",
    [conversationHash, terms, Math.max(1, Math.min(12, Number(limit) || 8))]
  );
  const records = [];
  for (const row of rows.rows) {
    try {
      const record = row.payload;
      if (record.scope !== 'private' || String(record.conversationId || '').toLowerCase() !== conversationId.toLowerCase()) continue;
      records.push(record);
    } catch (error) {
      console.warn('A legacy fast-recall cache record is unreadable:', error.message);
    }
  }
  if (Date.now() - lastRecallCleanupAt > 60 * 60 * 1000) {
    lastRecallCleanupAt = Date.now();
    void p.query(
      'DELETE FROM public.spi_tech_cloud_memory_recall WHERE id IN (SELECT id FROM public.spi_tech_cloud_memory_recall ORDER BY message_at DESC OFFSET $1)',
      [FAST_RECALL_MAX_ROWS]
    ).catch((error) => console.warn('Fast-recall cache cleanup failed:', error.message));
    void p.query("DELETE FROM public.spi_tech_cloud_memory_recall WHERE message_at < now() - interval '30 days'")
      .catch((error) => console.warn('Fast-recall expiry cleanup failed:', error.message));
  }
  if (!records.length) return '';
  const timeZone = process.env.BOT_TIME_ZONE || 'Africa/Kampala';
  return records.reverse().map((record) => {
    let at = record.timestamp || '';
    try { at = new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(record.timestamp)); } catch {}
    const speaker = record.direction === 'outgoing' ? 'Spi_tech' : (record.senderName || 'User');
    return '[' + at + '; ISO ' + String(record.timestamp || '') + '] ' + speaker + ': ' + String(record.text || '[' + record.messageType + ']').slice(0, 500);
  }).join('\n').slice(0, 4500);
}

export async function queueAutonomousCoreJournalEntry({ event, workItemId, proposalId = null, details = {} } = {}) {
  const safeEvent = String(event || '').trim().slice(0, 80);
  const safeWorkItemId = String(workItemId || '').trim().slice(0, 120);
  if (!safeEvent || !safeWorkItemId) return false;
  const record = {
    direction: 'outgoing', scope: 'private', conversationId: 'spi-tech:autonomous-core',
    senderId: 'spi-tech-autonomous-core', senderName: 'Spi_tech Autonomous Core',
    messageId: ['core-journal', safeWorkItemId, String(proposalId || 'none'), safeEvent].join(':'),
    timestamp: new Date().toISOString(), messageType: 'autonomous_work_journal', archiveCategory: 'autonomous_journal',
    text: JSON.stringify({ schemaVersion: 1, event: safeEvent, workItemId: safeWorkItemId,
      proposalId: proposalId ? String(proposalId).slice(0, 120) : null, recordedAt: new Date().toISOString(), details }).slice(0, 19000),
    media: { mimeType: '', fileName: '', fileLength: 0 }
  };
  return queueCloudMemoryMessage(record);
}

export async function closeCloudMemoryPool() {
  if (!pool) return;
  const active = pool;
  pool = null;
  ready = null;
  recallReady = null;
  lastRecallCleanupAt = 0;
  tigrisPausedUntil = 0;
  tigrisPauseReason = '';
  await active.end();
}
