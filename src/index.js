import express from 'express';
import pino from 'pino';
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';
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
let reconnectTimer;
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
    sock = makeWASocket({
      auth: state,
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
        pairingRequested = true;
        try {
          pairingCode = await sock.requestPairingCode(pairingNumber);
          logger.info('Pairing code generated; retrieve it through the protected /status endpoint.');
        } catch (error) {
          pairingRequested = false;
          lastError = error.message;
          pairingCode = null;
          logger.error({ err: error }, 'Could not generate WhatsApp pairing code');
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

app.get('/connect', (_req, res) => res.type('html').send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spytek WhatsApp connection</title>
<style>
body{font:16px system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 18px;color:#17202a}
input,button{box-sizing:border-box;width:100%;padding:13px;margin:8px 0;border:1px solid #bbb;border-radius:9px;font:inherit}
button{background:#075e54;color:white;border:0;font-weight:600}
#code{font:700 30px ui-monospace,monospace;letter-spacing:4px;text-align:center;padding:18px;background:#f1f5f4;border-radius:10px}
#message{white-space:pre-wrap;color:#394b59}
</style>
</head>
<body>
<h2>Connect Spytek to WhatsApp</h2>
<p>Enter your Render admin token. It is sent only to this Spytek server over HTTPS and is not saved by this page.</p>
<form id="form">
<input id="token" type="password" autocomplete="off" placeholder="Render admin token" required>
<button type="submit">Check connection</button>
</form>
<p id="message">Waiting for authorization.</p>
<div id="code" hidden></div>
<p id="steps" hidden>On your phone, open WhatsApp → Settings → Linked devices → Link a device → Link with phone number instead. Enter the code above.</p>
<script>
const form=document.getElementById('form');
const tokenInput=document.getElementById('token');
const message=document.getElementById('message');
const codeBox=document.getElementById('code');
const steps=document.getElementById('steps');
let timer;
async function refresh(){
  const token=tokenInput.value.trim();
  if(!token)return;
  try{
    const response=await fetch('/status',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const data=await response.json();
    if(!response.ok){message.textContent=response.status===401?'Admin token is incorrect. Check it in Render.':'Status unavailable: '+(data.error||response.status);return;}
    message.textContent='WhatsApp status: '+data.whatsapp;
    if(data.pairingCode){codeBox.hidden=false;codeBox.textContent=data.pairingCode;steps.hidden=false;}
    else if(data.whatsapp==='connected'){codeBox.hidden=true;steps.hidden=true;message.textContent='Spytek is connected to WhatsApp.';}
    else{codeBox.hidden=true;steps.hidden=true;message.textContent+=' — waiting for the pairing code. This page checks automatically.';}
    if(data.lastError)message.textContent+='\n'+data.lastError;
  }catch(error){message.textContent='Could not reach Spytek. Please retry.';}
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  clearInterval(timer);
  await refresh();
  timer=setInterval(refresh,4000);
});
</script>
</body>
</html>`));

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
      // Initial pairing number is supplied through Render environment variables,
      // never stored in the repository or printed to logs.
      pairingNumber = WHATSAPP_PHONE_NUMBER;
      await startWhatsApp();
    }
  } catch (error) {
    lastError = error.message;
    logger.error({ err: error }, 'Could not restore WhatsApp session');
  }
});
