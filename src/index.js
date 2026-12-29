import express from 'express';
import pino from 'pino';
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from '@whiskeysockets/baileys';
import fs from 'node:fs/promises';
import path from 'node:path';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || './data';
const AUTH_DIR = path.join(DATA_DIR, 'spytek-auth');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const WHATSAPP_PHONE_NUMBER = String(process.env.WHATSAPP_PHONE_NUMBER || '').replace(/\D/g, '');
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const INSTRUCTIONS = process.env.SPYTEK_INSTRUCTIONS ||
  'You are Spytek, a helpful, clear, friendly AI assistant. Keep WhatsApp replies concise unless the user asks for detail.';

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });
let sock;
let connecting = false;
let connected = false;
let lastError = null;
let pairingCode = null;
let pairingNumber = null;
let pairingRequested = false;
let pairingRateLimitedUntil = Date.parse(process.env.PAIRING_COOLDOWN_UNTIL || '') || 0;
let reconnectTimer;
const PAIRING_COOLDOWN_FILE = path.join(AUTH_DIR, 'pairing-rate-limit.json');
const PAIRING_COOLDOWN_MS = 30 * 60 * 1000;
const conversations = new Map();

await fs.mkdir(AUTH_DIR, { recursive: true });

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) return res.status(503).json({ error: 'ADMIN_TOKEN is not configured.' });
  const supplied = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!supplied || supplied !== ADMIN_TOKEN) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

function getText(message) {
  const m = message.message;
  return (m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || '').trim();
}

async function askSpytek(jid, userText) {
  if (!OPENAI_API_KEY) return 'Spytek is connected, but its AI brain is not configured yet. The owner needs to add OPENAI_API_KEY in the Render environment.';
  const history = conversations.get(jid) || [];
  const input = [...history.slice(-10), { role: 'user', content: userText }];
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: OPENAI_MODEL, instructions: INSTRUCTIONS, input, store: false }),
    signal: AbortSignal.timeout(60000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    logger.error({ status: response.status, error: payload?.error }, 'OpenAI request failed');
    throw new Error('The AI service could not complete that request.');
  }
  const answer = (payload.output || [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content || [])
    .filter((item) => item.type === 'output_text')
    .map((item) => item.text)
    .join('\n').trim();
  if (!answer) throw new Error('The AI returned an empty response.');
  conversations.set(jid, [...input, { role: 'assistant', content: answer }].slice(-12));
  return answer.slice(0, 4000);
}

async function startWhatsApp() {
  if (connecting || connected) return;
  connecting = true;
  lastError = null;
  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let waVersion;
    try {
      const latest = await fetchLatestBaileysVersion();
      waVersion = latest.version;
      logger.info({ waVersion, isLatest: latest.isLatest }, 'Using current WhatsApp Web protocol version');
    } catch (error) {
      logger.warn({ err: error }, 'Could not fetch current WhatsApp Web version; using Baileys default');
    }
    sock = makeWASocket({
      auth: state,
      ...(waVersion ? { version: waVersion } : {}),
      // Use an explicit Ubuntu/Chrome browser identity for headless Linux hosting.
      browser: ['Ubuntu', 'Chrome', '122.0.0'],
      logger: logger.child({ module: 'baileys' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldIgnoreJid: (jid) => jid?.endsWith('@g.us') === true,
    });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      // Baileys emits qr as a readiness signal in pairing-code mode.
      // Never expose or render the QR payload.
      if (qr && pairingNumber && !pairingRequested && !state.creds.registered) {
        if (Date.now() < pairingRateLimitedUntil) {
          lastError = 'WhatsApp temporarily rate-limited pairing. Wait for the cooldown to expire before requesting another code.';
          logger.warn({ retryAfter: new Date(pairingRateLimitedUntil).toISOString() }, 'Pairing request skipped during WhatsApp cooldown');
          return;
        }
        pairingRequested = true;
        try {
          pairingCode = await sock.requestPairingCode(pairingNumber);
          logger.info({ pairingCode }, 'WHATSAPP PAIRING CODE — enter this in WhatsApp Linked devices. Treat this code as a temporary login credential.');
        } catch (error) {
          pairingCode = null;
          const isRateLimited = /rate-overlimit/i.test(error?.message || '') || error?.data === 429 || error?.output?.statusCode === 429;
          if (isRateLimited) {
            pairingRateLimitedUntil = Date.now() + PAIRING_COOLDOWN_MS;
            lastError = 'WhatsApp rate-limited pairing requests. Spytek is pausing retries for 30 minutes.';
            await fs.writeFile(PAIRING_COOLDOWN_FILE, JSON.stringify({ until: pairingRateLimitedUntil }), 'utf8').catch(() => {});
            logger.error({ retryAfter: new Date(pairingRateLimitedUntil).toISOString() }, 'WhatsApp rate-limited pairing; automatic requests paused for 30 minutes');
          } else {
            pairingRequested = false;
            lastError = error.message;
            logger.error({ err: error }, 'Could not generate WhatsApp pairing code');
          }
        }
      }
      if (connection === 'open') {
        connected = true;
        connecting = false;
        pairingCode = null;
        pairingNumber = null;
        pairingRequested = false;
        lastError = null;
        logger.info('Spytek connected to WhatsApp');
      }
      if (connection === 'close') {
        connected = false;
        connecting = false;
        pairingCode = null;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        logger.warn({ statusCode, loggedOut }, 'WhatsApp connection closed');
        if (loggedOut) {
          pairingNumber = null;
          pairingRequested = false;
          lastError = 'WhatsApp logged out. Clear the saved session before pairing again.';
        } else if (Date.now() < pairingRateLimitedUntil) {
          connecting = false;
          pairingRequested = true;
          logger.warn({ retryAfter: new Date(pairingRateLimitedUntil).toISOString() }, 'Not reconnecting during WhatsApp pairing cooldown');
        } else {
          // 515/restart-required is part of Baileys' pairing/reconnect flow.
          pairingRequested = false;
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => startWhatsApp().catch((err) => { lastError = err.message; }), 3000);
        }
      }
    });
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const message of messages) {
        const jid = message.key?.remoteJid;
        if (!jid || message.key.fromMe || jid.endsWith('@g.us') || jid === 'status@broadcast') continue;
        const text = getText(message);
        if (!text) continue;
        try {
          await sock.sendPresenceUpdate('composing', jid);
          const answer = await askSpytek(jid, text);
          await sock.sendMessage(jid, { text: answer }, { quoted: message });
        } catch (error) {
          logger.error({ err: error }, 'Message handling failed');
          await sock.sendMessage(jid, { text: 'Sorry, Spytek had a temporary problem answering. Please try again shortly.' }).catch(() => {});
        } finally {
          await sock.sendPresenceUpdate('paused', jid).catch(() => {});
        }
      }
    });
  } catch (error) {
    connecting = false;
    lastError = error.message;
    logger.error({ err: error }, 'WhatsApp startup failed');
    throw error;
  }
}

app.get('/health', (_req, res) => res.json({ ok: true, app: 'Spytek' }));

app.get('/status', requireAdmin, (_req, res) => res.json({
  app: 'Spytek',
  whatsapp: connected ? 'connected' : connecting ? 'connecting' : 'disconnected',
  pairingCode,
  pairingNumber: pairingNumber ? `${pairingNumber.slice(0, 3)}••••••` : null,
  lastError,
  aiConfigured: Boolean(OPENAI_API_KEY),
}));

app.post('/pair', requireAdmin, async (req, res) => {
  const phone = String(req.body?.phoneNumber || '').replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(phone)) return res.status(400).json({
    error: 'Provide an international phone number, digits only. Uganda example: 2567XXXXXXXX.',
  });
  if (Date.now() < pairingRateLimitedUntil) return res.status(429).json({
    error: 'WhatsApp has temporarily rate-limited pairing. Wait before requesting another code.',
    retryAfter: new Date(pairingRateLimitedUntil).toISOString(),
  });
  if (connected) return res.status(409).json({ error: 'Spytek is already connected to WhatsApp.' });
  if (connecting) return res.status(409).json({ error: 'WhatsApp is already starting. Check /status shortly.' });
  pairingNumber = phone;
  pairingCode = null;
  pairingRequested = false;
  try {
    await startWhatsApp();
    res.status(202).json({ message: 'WhatsApp is starting. Check /status in a few seconds for the pairing code.' });
  } catch {
    res.status(500).json({ error: 'Could not start WhatsApp. Check service logs.' });
  }
});

app.listen(PORT, '0.0.0.0', async () => {
  logger.info({ port: PORT }, 'Spytek server is listening');
  // Only auto-connect when a previously paired session exists. A fresh install
  // waits for /pair so the initial pairing code can be requested.
  try {
    const { state } = await useMultiFileAuthState(AUTH_DIR);
    if (state.creds.registered) {
      await startWhatsApp();
    } else if (/^\d{8,15}$/.test(WHATSAPP_PHONE_NUMBER)) {
      try {
        const savedCooldown = JSON.parse(await fs.readFile(PAIRING_COOLDOWN_FILE, 'utf8'));
        pairingRateLimitedUntil = Math.max(pairingRateLimitedUntil, Number(savedCooldown.until) || 0);
      } catch {}
      // Initial pairing number is supplied through Render environment variables,
      // never stored in the repository or printed to logs.
      pairingNumber = WHATSAPP_PHONE_NUMBER;
      if (Date.now() < pairingRateLimitedUntil) {
        lastError = 'WhatsApp pairing cooldown is active. Spytek will wait before requesting another code.';
        const delay = pairingRateLimitedUntil - Date.now();
        logger.warn({ retryAfter: new Date(pairingRateLimitedUntil).toISOString() }, 'Skipping automatic pairing during saved cooldown');
        reconnectTimer = setTimeout(() => {
          if (!connected && !connecting) startWhatsApp().catch((err) => { lastError = err.message; });
        }, delay);
        return;
      }
      await startWhatsApp();
    }
  } catch (error) {
    lastError = error.message;
    logger.error({ err: error }, 'Could not restore WhatsApp session');
  }
});
