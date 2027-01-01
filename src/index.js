import './suppress-signal-session-logs.js';
import 'dotenv/config';
import express from 'express';
import pino from 'pino';
import os from 'node:os';
import * as baileys from '@whiskeysockets/baileys';
import { Pool } from 'pg';
import { registerDashboardRoutes } from './dashboard.js';
import { reconnectDelay } from './reliability.js';
import { resolveWhatsAppWebVersion, resetWhatsAppWebVersionCache } from './whatsapp-version.js';
import { closeStore, getBotSettings, updateBotSettings, recordMineMonitoringEvent, getMineAppreciationHistory, archiveMineMessage } from './store.js';
import { useSupabaseAuthState, clearSupabaseAuthState } from './supabase-auth.js';
import { acquireWhatsAppInstanceLock, resolveWhatsAppLockConnectionString } from './whatsapp-instance-lock.js';
import { createOutgoingMessageCache } from './outgoing-message-cache.js';
import { getMineArchiveContext } from './mine-archive-context.js';
import { registerDeviceGateway, closeDeviceGateway, recordSpiTechEvent } from './device-gateway.js';
import { closePersonalVaultPool } from './personal-vault.js';
import { processAutonomyCycle, ensureStatusPublisherActivation } from './autonomy-engine.js';
import { createIncomingMessageArchiveRecord, createOutgoingMessageArchiveRecord, queueCloudMemoryMessage, flushCloudMemoryArchive, closeCloudMemoryPool } from './cloud-memory.js';
import { closeResearchKnowledgePool } from './research.js';

import {
  handleMessage,
  handleParticipantUpdate,
  clearIdleTimers
} from './message-handler.js';
import { processProactiveCheckins } from './checkins.js';
import { isMineAppreciationDue, sendMineAppreciationOnce } from './mine-appreciation.js';
import { generateMineProactiveMessage } from './brain.js';
import { findOwnerPrivateChatJid, processOwnerGreeting, recordOwnerActivity } from './owner-greetings.js';
import { processDueSuspensions } from './moderation.js';
import { processGroupIntelligenceSchedules } from './group-intelligence.js';
import { isWhatsAppStatusMessage, purgeExpiredStatusUpdates, saveStatusUpdate, updateStatusMute } from './status-intelligence.js';
import { processStatusInteraction } from './status-interactions.js';
import { withAIUsageCategory } from './ai-usage.js';
import { createStatusAudienceTracker, resolveCurrentStatusAudience } from './status-audience.js';

const makeWASocket =
  typeof baileys.default === 'function'
    ? baileys.default
    : typeof baileys.default?.default === 'function'
      ? baileys.default.default
      : baileys.makeWASocket;

const {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore
} = baileys;

if (typeof makeWASocket !== 'function') {
  throw new Error('Baileys makeWASocket function was not found.');
}

if (!useMultiFileAuthState || !fetchLatestWaWebVersion) {
  throw new Error('Required Baileys functions are missing.');
}

const app = express();
const PORT = process.env.PORT || 3000;
const APP_VERSION = '0.1.41';
const RELEASE_REVISION = 'REV-023-MANDATORY-STATUS-RESPONSES';

const phoneNumber = (process.env.WHATSAPP_PHONE_NUMBER || '').replace(/\D/g, '');
const isValidPairingPhoneNumber = /^[0-9]{7,15}$/.test(phoneNumber);

// Baileys info/debug logs can dump Signal session internals. Keep protocol logs at warn.
// Never enable verbose protocol logging: Signal session objects can contain cryptographic state.
const logger = pino({ level: 'warn' });
const outgoingMessageCache = createOutgoingMessageCache({ ttlMs: 24 * 60 * 60 * 1000, maxEntries: 1000 });
const statusAudienceTracker = createStatusAudienceTracker({ resolveAudience: resolveCurrentStatusAudience });

// Prefer the exact private-chat JID observed from the verified owner. This
// keeps scheduled owner notifications on the same LID/PN addressing mode.
function getOwnerChatJid(socket, ownerNumber) {
  const remembered = socket?.spiTechOwnerChatJid;
  if (typeof remembered === 'string' &&
      (remembered.endsWith('@lid') || remembered.endsWith('@s.whatsapp.net'))) {
    return remembered;
  }
  return `${ownerNumber}@s.whatsapp.net`;
}

function getStatusOwnerJids(socket) {
  const ownerNumber = String(process.env.OWNER_PHONE_NUMBER || '').replace(/[^0-9]/g, '');
  return [...new Set([
    socket?.user?.id,
    socket?.user?.lid,
    socket?.user?.phoneNumber,
    ownerNumber && `${ownerNumber}@s.whatsapp.net`
  ].filter((jid) => typeof jid === 'string' && jid.trim()))];
}
app.use(express.json({ limit: '16kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

let sock = null;
let releaseWhatsAppInstanceLock = null;
let isConnected = false;
let isStarting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let shuttingDown = false;
let proactiveCheckinRunning = false;
let pairingCodeRequested = false;
let lastConnectionUpdate = null;
let whatsAppVersionSource = null;
let lastIncomingMessageAt = null;
let runtimeErrorCount = 0;
let lastRuntimeError = null;

function recordRuntimeError(area, error) {
  runtimeErrorCount += 1;
  lastRuntimeError = { area, at: new Date().toISOString() };
  console.error(area + ':', error?.message || error);
  void recordSpiTechEvent({ eventType: 'runtime_error', scope: 'system', outcome: 'failed', component: area });
}

app.get('/', (req, res) => {
  res.send('Spytek server is running.');
});

app.get('/health', (req, res) => {
  res.json({
    service: 'Spytek',
    appVersion: APP_VERSION,
    revision: RELEASE_REVISION,
    baileysVersion: '7.3.1',
    releaseTrack: 'experimental',
    gitSha: process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT_SHA || null,
    deployId: process.env.RENDER_DEPLOY_ID || null,
    server: 'running',
    whatsapp: isConnected ? 'connected' : 'not connected',
    connectionState: isConnected ? 'open' : (isStarting ? 'connecting' : 'close'),
    whatsAppVersionSource,
    starting: isStarting,
    uptimeSeconds: Math.floor(process.uptime()),
    runtimeErrorCount,
    lastConnectionUpdate,
    lastIncomingMessageAt
  });
});

app.get('/ready', (req, res) => {
  const ready = isConnected && Boolean(sock) && !shuttingDown;
  res.status(ready ? 200 : 503).json({ service: 'Spytek', ready, whatsapp: isConnected ? 'connected' : 'disconnected' });
});

registerDeviceGateway(app, () => {
  const memory = process.memoryUsage();
  return {
    isConnected,
    isStarting,
    uptimeSeconds: process.uptime(),
    rssBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    heapTotalBytes: memory.heapTotal,
    externalBytes: memory.external,
    cpuCores: os.availableParallelism?.() || os.cpus().length,
    loadAverage: os.loadavg()
  };
});

registerDashboardRoutes(
  app,
  () => ({ isConnected, isStarting, lastConnectionUpdate, lastIncomingMessageAt, runtimeErrorCount, lastRuntimeError, memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024) }),
  async () => (sock && isConnected ? sock.groupFetchAllParticipating() : null)
);

const server = app.listen(PORT, () => {
  console.log(`Spytek server listening on port ${PORT}`);
  void recordSpiTechEvent({ eventType: 'bot_started', scope: 'system', outcome: 'started', component: 'runtime' });
});

let statusCleanupRunning = false;
const statusCleanupTimer = setInterval(async () => {
  if (statusCleanupRunning || shuttingDown) return;
  statusCleanupRunning = true;
  try {
    const removed = await purgeExpiredStatusUpdates();
    if (removed) console.info('Spytek Status Intelligence expired ' + removed + ' old Status record(s).');
  } catch (error) {
    recordRuntimeError('Status retention cleanup', error);
  } finally {
    statusCleanupRunning = false;
  }
}, 5 * 60 * 1000);
statusCleanupTimer.unref?.();
void purgeExpiredStatusUpdates().catch((error) => {
  console.warn('Initial Status retention cleanup failed:', error.message);
});

// Resume 24-hour suspensions from persistent storage after deploys/restarts.
let suspensionSchedulerRunning = false;
const suspensionTimer = setInterval(async () => {
  if (!sock || !isConnected || suspensionSchedulerRunning || shuttingDown) return;
  suspensionSchedulerRunning = true;
  try {
    await processDueSuspensions(sock);
  } catch (error) {
    recordRuntimeError('Suspension scheduler', error);
  } finally {
    suspensionSchedulerRunning = false;
  }
}, 60 * 1000);
suspensionTimer.unref?.();

// Persistent group-intelligence scheduler: monthly report preparation and
// event reminders. Reminders are sent only while the relevant group is awake.
let groupIntelligenceRunning = false;
const groupIntelligenceTimer = setInterval(async () => {
  if (!sock || !isConnected || groupIntelligenceRunning || shuttingDown) return;
  groupIntelligenceRunning = true;
  try {
    const result = await withAIUsageCategory('background_group_intelligence', () => processGroupIntelligenceSchedules(sock));
    if (result.reports || result.weeklyReports || result.reminders) {
      console.info('Spytek group intelligence: prepared ' + result.reports + ' monthly report(s), sent ' + result.weeklyReports + ' weekly report(s) and ' + result.reminders + ' event reminder(s).');
    }
  } catch (error) {
    recordRuntimeError('Group intelligence scheduler', error);
  } finally {
    groupIntelligenceRunning = false;
  }
}, 60 * 1000);
groupIntelligenceTimer.unref?.();

// Private-chat feature alert delivery is retired. Release announcements belong in Status.
// Autonomous intelligence runs on the existing connected socket. Its own
// persisted cadence limits actions; it never creates a second WhatsApp session.
let autonomyRunning = false;
const autonomyTimer = setInterval(async () => {
  if (!sock || !isConnected || autonomyRunning || shuttingDown) return;
  autonomyRunning = true;
  try {
    const result = await withAIUsageCategory('background_autonomy', () => processAutonomyCycle(sock, Date.now(), sock.spiTechStatusPublisher || {}));
    if (result.groupActions || result.statusPublished) {
      console.info('Spytek autonomy: completed ' + result.groupActions + ' group action(s); status published=' + result.statusPublished + '.');
    }
  } catch (error) {
    recordRuntimeError('Autonomous intelligence scheduler', error);
  } finally {
    autonomyRunning = false;
  }
}, 5 * 60 * 1000);
autonomyTimer.unref?.();

// Research is request-driven only. No background curriculum or topic discovery runs here.

let cloudMemoryFlushRunning = false;
const cloudMemoryTimer = setInterval(async () => {
  if (cloudMemoryFlushRunning || shuttingDown) return;
  cloudMemoryFlushRunning = true;
  try { await flushCloudMemoryArchive({ limit: 200 }); }
  catch (error) { console.warn('Cloud memory flush failed:', error.message); }
  finally { cloudMemoryFlushRunning = false; }
}, 30 * 1000);
cloudMemoryTimer.unref?.();

// Proactive check-ins are isolated from normal message handling and run only
// while WhatsApp is connected. A missed run is harmless; due recipients are
// re-evaluated on the next interval.
const proactiveCheckinTimer = setInterval(async () => {
  if (!sock || !isConnected || proactiveCheckinRunning || shuttingDown) return;
  proactiveCheckinRunning = true;
  try {
    const sent = await withAIUsageCategory('background_checkins', () => processProactiveCheckins(sock));
    if (sent) console.log(`Spytek sent ${sent} private inactivity check-in(s).`);
  } catch (error) {
    recordRuntimeError('Proactive check-in scheduler', error);
  } finally {
    proactiveCheckinRunning = false;
  }
}, 30 * 60 * 1000);
proactiveCheckinTimer.unref?.();

// Mine sends one context-aware caring note in each of four daily Kampala time windows.
// Claimed-but-unconfirmed sends remain blocked to avoid accidental duplicates.
let mineAppreciationRunning = false;
const mineAppreciationTimer = setInterval(async () => {
  if (!sock || !isConnected || mineAppreciationRunning || shuttingDown) return;
  if (String(process.env.MINE_ENABLED || '').toLowerCase() !== 'true') return;
  mineAppreciationRunning = true;
  try {
    const settings = await getBotSettings();
    const mine = settings.mineExperience || {};
    if (!mine.enabled || mine.optedOut || !mine.jid || !mine.activatedAt) return;

    const history = await getMineAppreciationHistory();
    if (history.some((entry) => entry.status === 'claimed')) return;
    const now = new Date();
    if (!isMineAppreciationDue({ activatedAt: mine.activatedAt, lastActivityAt: mine.lastActivityAt, history, now })) return;

    const latest = await getBotSettings();
    const current = latest.mineExperience || {};
    if (!current.enabled || current.optedOut || !current.jid || !current.activatedAt) return;
    const latestHistory = await getMineAppreciationHistory();
    if (latestHistory.some((entry) => entry.status === 'claimed')) return;
    const deliveryNow = new Date();
    if (!isMineAppreciationDue({ activatedAt: current.activatedAt, lastActivityAt: current.lastActivityAt, history: latestHistory, now: deliveryNow })) return;

    const localHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Kampala', hour: '2-digit', hourCycle: 'h23' }).format(deliveryNow));
    const slot = localHour < 11 ? 'morning' : localHour < 16 ? 'after_lunch' : localHour < 22 ? 'night' : 'later_night';
    const result = await sendMineAppreciationOnce(sock, current.jid, {
      getHistory: async () => latestHistory,
      now: deliveryNow,
      slot,
      generateMessage: () => withAIUsageCategory('background_mine', () => generateMineProactiveMessage({
        conversationId: 'mine:' + current.jid,
        displayName: current.displayName,
        preferences: current.chatPreferences || [],
        emojiPreference: current.emojiPreference || 'off'
      }))
    });
    if (result.sent) console.info(`Mine sent a ${slot} caring note.`);
    else if (result.reason !== 'candidate_space_exhausted') console.info('Mine caring note was safely skipped:', result.reason);
  } catch (error) {
    recordRuntimeError('Mine appreciation scheduler', error);
  } finally {
    mineAppreciationRunning = false;
  }
}, 15 * 60 * 1000);
mineAppreciationTimer.unref?.();


// Owner-only personal check-ins use a persisted randomized 36-hour-to-5-day
// interval, and only send after at least 24 hours without an owner message.
let ownerGreetingRunning = false;
const ownerGreetingTimer = setInterval(async () => {
  if (!sock || !isConnected || ownerGreetingRunning || shuttingDown) return;
  ownerGreetingRunning = true;
  try {
    const ownerNumber = String(process.env.OWNER_PHONE_NUMBER || '').replace(/\D/g, '');
    if (ownerNumber.length < 7 || ownerNumber.length > 15) return;
    const sent = await processOwnerGreeting(sock, getOwnerChatJid(sock, ownerNumber));
    if (sent) console.info('Spytek sent a personal owner greeting.');
  } catch (error) {
    recordRuntimeError('Owner greeting scheduler', error);
  } finally {
    ownerGreetingRunning = false;
  }
}, 15 * 60 * 1000);
ownerGreetingTimer.unref?.();
 
// No scheduled news polling: external research happens only in response to an incoming request.

// Autonomous engineering planner and work queue removed; normal request-driven research remains available.

function scheduleReconnect(delay = null) {
  if (reconnectTimer || shuttingDown) return;
  const waitMs = Number.isFinite(delay) ? Math.max(1000, delay) : reconnectDelay(reconnectAttempts++);
  console.log(`Spytek reconnect scheduled in ${Math.round(waitMs / 1000)}s.`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    pairingCodeRequested = false;
    startWhatsApp();
  }, waitMs);
  reconnectTimer.unref?.();
}

async function startWhatsApp() {
  if (shuttingDown) return;
  if (isStarting) {
    console.log('WhatsApp startup already in progress.');
    return;
  }

  isStarting = true;

  try {
    console.log('Starting Spytek WhatsApp connection...');

    let state;
    let saveCreds;

    if (process.env.DATABASE_URL) {
      if (!globalThis.spiTechSupabasePool) {
        globalThis.spiTechSupabasePool = new Pool({
          connectionString: process.env.DATABASE_URL,
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000
        });
      }

      // Session-level advisory locks require a persistent PostgreSQL session.
      // Keep this one-connection pool separate from the app's transaction-pooled
      // DATABASE_URL so PgBouncer cannot move the lock/unlock calls between sessions.
      if (!globalThis.spiTechWhatsAppLockPool) {
        const lockDatabaseUrl = resolveWhatsAppLockConnectionString(
          process.env.WHATSAPP_LOCK_DATABASE_URL,
          process.env.DATABASE_URL
        );
        globalThis.spiTechWhatsAppLockPool = new Pool({
          connectionString: lockDatabaseUrl,
          max: 1,
          idleTimeoutMillis: 0,
          connectionTimeoutMillis: 10000
        });
        console.info('WhatsApp session lock configured with a direct PostgreSQL connection.');
      }

      // Render may briefly run old and new processes together during a
      // zero-downtime deploy; only the direct-session lock holder opens Baileys.
      if (!releaseWhatsAppInstanceLock) {
        let waitNoticeLogged = false;
        releaseWhatsAppInstanceLock = await acquireWhatsAppInstanceLock(
          globalThis.spiTechWhatsAppLockPool,
          {
            shouldStop: () => shuttingDown,
            onWait: () => {
              if (waitNoticeLogged) return;
              waitNoticeLogged = true;
              console.info('Waiting for the previous Spytek process to release the WhatsApp session lock.');
            }
          }
        );
        if (!releaseWhatsAppInstanceLock) return;
        console.info('Spytek acquired the exclusive WhatsApp session lock.');
      }

      const authState = await useSupabaseAuthState(globalThis.spiTechSupabasePool, './auth_info');
      state = authState.state;
      saveCreds = authState.saveCreds;
      console.log('WhatsApp auth storage: Supabase PostgreSQL.');
    } else {
      const authState = await useMultiFileAuthState('./auth_info');
      state = authState.state;
      saveCreds = authState.saveCreds;
      console.log('WhatsApp auth storage: local auth_info folder (DATABASE_URL not set).');
    }

    // Do not let a startup that was interrupted by Render's SIGTERM open a
    // socket after its instance lock has already been released.
    if (shuttingDown) return;

    // Negotiate the WhatsApp Web version supported by the installed Baileys
    // release before creating each socket; this avoids an outdated default
    // protocol version causing immediate 405 connection closures.
    const negotiated = await resolveWhatsAppWebVersion(fetchLatestWaWebVersion);
    const { version, source } = negotiated;
    whatsAppVersionSource = source;
    console.info(version
      ? `Selected WhatsApp Web protocol version: ${version.join('.')} (source: ${source})`
      : `Selected installed Baileys bundled WhatsApp Web version (source: ${source}).`);
    if (shuttingDown) return;
    // Keep the cached key-store handle so app-state snapshot refreshes can
    // invalidate both the five-minute cache and the durable database version.
    const authKeyStore = makeCacheableSignalKeyStore(state.keys, logger);
    const currentSock = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      auth: {
        creds: state.creds,
        // Cache Signal keys in-process to avoid a PostgreSQL round-trip for every
        // encrypt/decrypt operation; writes still persist through the DB-backed store.
        keys: authKeyStore
      },
      browser: ['Ubuntu', 'Chrome', '20.0.04'],
      printQRInTerminal: false,
      markOnlineOnConnect: true,
      syncFullHistory: false,
      // Verify app-state patch and snapshot MACs. This turns otherwise silent
      // key mismatches into explicit diagnostics and prevents bad state being trusted.
      appStateMacVerification: { patch: true, snapshot: true },
      // Keep recent outgoing messages available for Baileys retry requests.
      // The cache is in-memory only, bounded to 1,000 messages and 24 hours.
      getMessage: async (key) => outgoingMessageCache.get(key)
    });

    // Cache the original message proto after each successful send. Baileys
    // can then resend it if the recipient reports a decryption/delivery issue.
    const originalSendMessage = currentSock.sendMessage.bind(currentSock);
    currentSock.sendMessage = async (...args) => {
      try {
        const sent = await originalSendMessage(...args);
        outgoingMessageCache.remember(sent);
        const recipient = args[0];
        const scope = typeof recipient === 'string'
          ? (recipient.endsWith('@g.us') ? 'group' : 'private')
          : 'system';
        void recordSpiTechEvent({ eventType: 'message_sent', scope, outcome: 'sent', component: 'whatsapp' });
        const isStatusReaction = Boolean(args[1]?.react && (args[1].react.key?.remoteJid === 'status@broadcast' || args[2]?.groupStatus === true));
        const isStatusBroadcast = recipient === 'status@broadcast';
        if (!isStatusReaction && !isStatusBroadcast) {
          void queueCloudMemoryMessage(createOutgoingMessageArchiveRecord({ recipient, payload: args[1] || {}, sent, ownJid: currentSock.user?.id || '' }))
            .catch((archiveError) => console.warn('Outgoing cloud archive queue failed:', archiveError.message));
        }

        // Archive only messages addressed to Mine's configured contact or
        // emitted inside the isolated owner test-mode async context.
        try {
          const context = getMineArchiveContext();
          const mineDigits = String(process.env.MINE_WHATSAPP_NUMBER || '').replace(/\D/g, '');
          const recipientDigits = typeof recipient === 'string' ? recipient.replace(/\D/g, '') : '';
          const isGirlfriendChat = Boolean(mineDigits && recipientDigits === mineDigits);
          const archiveContext = isGirlfriendChat
            ? { conversationId: 'mine:girlfriend', persona: 'girlfriend' }
            : context;
          if (archiveContext) {
            const payload = args[1] || {};
            const mediaKey = ['image', 'video', 'audio', 'document', 'sticker'].find((key) => payload[key] !== undefined);
            const mediaValue = mediaKey ? payload[mediaKey] : null;
            const mediaBytes = Buffer.isBuffer(mediaValue) || mediaValue instanceof Uint8Array
              ? Buffer.from(mediaValue)
              : null;
            const contentText = typeof payload.text === 'string' ? payload.text
              : typeof payload.caption === 'string' ? payload.caption
                : mediaKey ? '' : JSON.stringify(payload).slice(0, 12000);
            const configuredMediaLimit = Number(process.env.MINE_ARCHIVE_MAX_MEDIA_BYTES || 64 * 1024 * 1024);
            const mediaLimit = Number.isFinite(configuredMediaLimit)
              ? Math.max(1024 * 1024, Math.min(128 * 1024 * 1024, configuredMediaLimit))
              : 64 * 1024 * 1024;
            const archiveWarning = mediaKey && !mediaBytes
              ? 'Outgoing media payload did not expose raw bytes to the archive.'
              : mediaBytes && mediaBytes.length > mediaLimit
                ? 'Outgoing media exceeds the configured per-file archive limit.'
                : null;
            const saved = await archiveMineMessage({
              conversationId: archiveContext.conversationId,
              persona: archiveContext.persona,
              direction: 'outgoing',
              messageId: sent?.key?.id,
              timestamp: new Date(),
              content: contentText,
              rawMessage: payload,
              messageType: mediaKey || (payload.audio ? 'audio' : 'text'),
              archiveWarning,
              media: mediaBytes && !archiveWarning ? {
                kind: mediaKey,
                mimeType: String(payload.mimetype || (mediaKey === 'audio' ? 'audio/ogg' : 'application/octet-stream')),
                fileName: String(payload.fileName || ''),
                bytes: mediaBytes
              } : null
            });
            if (saved.saved) void recordMineMonitoringEvent(mediaBytes && !archiveWarning ? 'archive_media_saved' : 'archive_message_saved');
            if (archiveWarning) void recordMineMonitoringEvent('archive_failed');
          }
        } catch (archiveError) {
          console.error('Mine outgoing chat archive failed:', archiveError.message);
          void recordMineMonitoringEvent('archive_failed');
        }
        return sent;
      } catch (error) {
        const recipient = args[0];
        const scope = typeof recipient === 'string' && recipient.endsWith('@g.us') ? 'group' : 'private';
        void recordSpiTechEvent({ eventType: 'message_send_failed', scope, outcome: 'failed', component: 'whatsapp' });
        throw error;
      }
    };

    sock = currentSock;

    // Load the last WhatsApp Status privacy snapshot. Baileys emits updates but
    // does not retain this setting for the application across process restarts.
    statusAudienceTracker.reset();
    const savedBotSettings = await getBotSettings();
    if (savedBotSettings.statusAudiencePrivacy) {
      statusAudienceTracker.recordPrivacy(savedBotSettings.statusAudiencePrivacy);
    }
    let statusPrivacyPersistence = Promise.resolve();

    let statusAudienceSyncPromise = null;
    const refreshStatusAudience = async () => {
      if (statusAudienceSyncPromise) return statusAudienceSyncPromise;
      statusAudienceSyncPromise = (async () => {
        if (sock !== currentSock || !isConnected) throw new Error('WhatsApp is not connected.');
        if (typeof currentSock.resyncAppState !== 'function' || typeof authKeyStore?.set !== 'function') {
          throw new Error('Baileys app-state resynchronisation is unavailable.');
        }

        statusAudienceTracker.beginPrivacyRefresh();
        statusAudienceTracker.beginFullContactSync();
        try {
          // critical_unblock_low is Baileys' saved-address-book collection.
          // regular_high contains status_privacy (verified against Baileys 7.3.1).
          // Null both stored versions through the cache wrapper to force fresh
          // server snapshots; this does not touch credentials or Signal sessions.
          const collections = ['critical_unblock_low', 'regular_high'];
          const versionsToReset = Object.fromEntries(collections.map((name) => [name, null]));
          await authKeyStore.set({ 'app-state-sync-version': versionsToReset });
          await currentSock.resyncAppState(collections, false);
          await statusPrivacyPersistence;

          // Baileys 7.3.1 resolves resyncAppState even when an individual
          // collection quietly gives up. A successfully fetched snapshot is
          // persisted as an app-state version, so verify both versions after
          // the resync instead of treating a resolved Promise as proof.
          const syncedVersions = await authKeyStore.get('app-state-sync-version', collections);
          if (!syncedVersions?.critical_unblock_low || !syncedVersions?.regular_high) {
            throw new Error('WhatsApp did not complete both the saved-contact and Status-privacy app-state snapshots.');
          }

          const synced = statusAudienceTracker.getDiagnostics();
          if (!synced.statusPrivacySynced) {
            throw new Error('WhatsApp did not supply the current Status privacy setting in the fresh snapshot.');
          }
          if (!statusAudienceTracker.completeFullContactSync()) {
            throw new Error('The complete WhatsApp contact snapshot could not be verified.');
          }
          const ready = statusAudienceTracker.getDiagnostics();
          console.info('WhatsApp Status audience snapshot refreshed:', {
            statusPrivacySynced: ready.statusPrivacySynced,
            contactsComplete: ready.contactsComplete,
            contactCount: ready.contactCount,
            mappingCount: ready.mappingCount
          });
          return ready;
        } catch (error) {
          statusAudienceTracker.abortFullContactSync('baileys_app_state_resync_failed');
          throw error;
        }
      })();
      try {
        return await statusAudienceSyncPromise;
      } finally {
        statusAudienceSyncPromise = null;
      }
    };

    currentSock.spiTechStatusPublisher = {
      tracker: statusAudienceTracker,
      refreshAudience: refreshStatusAudience,
      getOwnerJids: () => getStatusOwnerJids(currentSock)
    };

    // statusPrivacy is the authoritative WhatsApp setting. Persist the latest
    // event so reconnects can apply deltas, while refreshing contacts from a
    // full snapshot before each publication to account for additions/removals.
    currentSock.ev.on('settings.update', (event) => {
      if (sock !== currentSock || event?.setting !== 'statusPrivacy') return;
      const accepted = statusAudienceTracker.recordPrivacy(event.value);
      if (accepted) {
        const privacySnapshot = statusAudienceTracker.getStoredPrivacy();
        statusPrivacyPersistence = updateBotSettings((settings) => ({ ...settings, statusAudiencePrivacy: privacySnapshot }))
          .catch((error) => {
            console.warn('Could not persist the latest Status privacy setting:', error.message);
          });
      }
      const diagnostics = statusAudienceTracker.getDiagnostics();
      console.info('Status privacy snapshot received:', {
        accepted,
        privacyMode: diagnostics.privacyMode,
        customListCount: diagnostics.customListCount
      });
    });
    currentSock.ev.on('contacts.upsert', (items) => {
      if (sock === currentSock) statusAudienceTracker.recordContacts(items);
    });
    currentSock.ev.on('contacts.update', (items) => {
      if (sock === currentSock) statusAudienceTracker.recordContactUpdates(items);
    });
    currentSock.ev.on('lid-mapping.update', (mapping) => {
      if (sock === currentSock) statusAudienceTracker.recordMapping(mapping);
    });
    currentSock.ev.on('messaging-history.set', ({ lidPnMappings = [] } = {}) => {
      if (sock !== currentSock || !Array.isArray(lidPnMappings)) return;
      for (const mapping of lidPnMappings) statusAudienceTracker.recordMapping(mapping);
    });
    currentSock.ev.on('contacts.lid-change', () => {
      if (sock === currentSock) statusAudienceTracker.invalidate('contact_lid_mapping_changed');
    });
    currentSock.ev.on('contacts.number-change', () => {
      if (sock === currentSock) statusAudienceTracker.invalidate('contact_number_changed');
    });
    currentSock.ev.on('contacts.sync-request', () => {
      if (sock === currentSock) statusAudienceTracker.invalidate('contacts_sync_requested');
    });

    currentSock.ev.on('creds.update', () => {
      // EventEmitter does not await async listeners. Catch persistence failures
      // here so a transient PostgreSQL error cannot become an unhandled rejection.
      void Promise.resolve()
        .then(() => saveCreds())
        .catch((error) => recordRuntimeError('WhatsApp credential persistence', error));
    });

    currentSock.ev.on('connection.update', async (update) => {
      if (sock !== currentSock) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr && !state.creds.registered && !pairingCodeRequested) {
        if (!phoneNumber) {
          console.error('Pairing required, but WHATSAPP_PHONE_NUMBER is missing.');
        } else if (!isValidPairingPhoneNumber) {
          console.error('Pairing required, but WHATSAPP_PHONE_NUMBER must contain 7–15 digits including the country code.');
        } else {
          pairingCodeRequested = true;

          try {
            console.log('Requesting WhatsApp pairing code...');

            const code =
              await currentSock.requestPairingCode(phoneNumber);

            if (process.env.WHATSAPP_PAIRING_CODE_LOGGING === 'true') {
              console.warn('TEMPORARY SECURITY OVERRIDE: WhatsApp pairing-code logging is enabled.');
              console.log('WhatsApp pairing code:', code);
              console.log('Enter it in WhatsApp > Linked Devices > Link with phone number instead.');
              process.env.WHATSAPP_PAIRING_CODE_LOGGING = 'false';
            } else {
              console.info('WhatsApp pairing code generated; plaintext logging is disabled. If a fresh pairing is required, enable WHATSAPP_PAIRING_CODE_LOGGING temporarily and disable it immediately after pairing.');
            }
          } catch (error) {
            pairingCodeRequested = false;
            console.error('Pairing code request failed:', error.message);
          }
        }
      }

      if (connection) {
        lastConnectionUpdate = new Date().toISOString();
      }

      if (connection === 'open') {
        reconnectAttempts = 0;
        isConnected = true;
        console.log('Spytek WhatsApp connection: OPEN');
        // Rebuild the Status privacy + saved-contact snapshot on every live
        // connection, rather than waiting for the next hourly AI Status cycle.
        // Give Baileys' own initial sync a short head start; the publisher stays
        // fail-closed until both snapshots and the audience resolve successfully.
        const startupAudienceRefresh = setTimeout(() => {
          if (sock !== currentSock || !isConnected || shuttingDown) return;
          void refreshStatusAudience()
            .then((ready) => console.info('Startup WhatsApp Status audience sync completed:', {
              statusPrivacySynced: ready.statusPrivacySynced,
              contactsComplete: ready.contactsComplete,
              contactCount: ready.contactCount,
              mappingCount: ready.mappingCount
            }))
            .then(() => {
              const resolution = statusAudienceTracker.resolve(getStatusOwnerJids(currentSock));
              console.info('Startup WhatsApp Status audience readiness:', {
                ready: resolution.ready,
                reason: resolution.reason,
                detail: resolution.detail,
                audienceSize: Array.isArray(resolution.audience) ? resolution.audience.length : 0,
                ownerIncluded: resolution.ownerIncluded
              });
            })
            .catch((error) => console.warn('Startup WhatsApp Status audience sync failed; publishing remains blocked:', error.message));
        }, 30_000);
        startupAudienceRefresh.unref?.();
        void ensureStatusPublisherActivation()
          .then((result) => console.info('Status publisher owner approval:', result.enabled ? (result.migrated ? 'activated from the owner request' : 'already enabled') : 'currently disabled by owner setting'))
          .catch((error) => recordRuntimeError('Status publisher activation', error));
        void currentSock.sendPresenceUpdate('available').catch((error) => console.warn('WhatsApp online presence update failed:', error.message));
        void recordSpiTechEvent({ eventType: 'connection_changed', scope: 'system', outcome: 'connected', component: 'whatsapp' });
        // Private release alerts were retired; feature details remain on-demand via !updates.
      }

      if (connection === 'close') {
        statusAudienceTracker.reset();
        isConnected = false;
        sock = null;
        clearIdleTimers();

        const statusCode =
          lastDisconnect?.error?.output?.statusCode;

        void recordSpiTechEvent({ eventType: 'connection_changed', scope: 'system', outcome: 'disconnected', component: 'whatsapp', detail: `status=${Number.isInteger(statusCode) ? statusCode : 'unknown'};reason=${statusCode === DisconnectReason.loggedOut ? 'logged_out' : 'transient_or_unknown'}` });
        console.error(
          'WhatsApp connection closed. Status:',
          statusCode || 'unknown'
        );
        if (statusCode === DisconnectReason.restartRequired) {
          console.info('WhatsApp requested a normal restart after pairing (515). Saved credentials are preserved; reconnecting once.');
          scheduleReconnect(1500);
          return;
        }

        if (statusCode === 405) {
          resetWhatsAppWebVersionCache();
          console.error('WhatsApp rejected the WebSocket handshake (405). Cleared the cached protocol revision; the next attempt will fetch a fresh version from WhatsApp or the maintained registry. Saved authentication will be preserved.');
          void recordSpiTechEvent({ eventType: 'connection_changed', scope: 'system', outcome: 'version_rejected', component: 'whatsapp', detail: 'http_405_live_version_refresh' });
        }

        if (statusCode === DisconnectReason.loggedOut) {
          console.error('WhatsApp reported loggedOut (401). Saved authentication is being preserved for diagnosis.');

          // A 401 is a definitive logged-out signal from Baileys, but automatic
          // deletion can destroy useful session evidence and create endless
          // pair/clear loops. Require an explicit, temporary owner opt-in.
          if (process.env.WHATSAPP_CLEAR_AUTH_ON_LOGGED_OUT === 'true' &&
              process.env.DATABASE_URL && globalThis.spiTechSupabasePool) {
            try {
              const deleted = await clearSupabaseAuthState(globalThis.spiTechSupabasePool);
              process.env.WHATSAPP_CLEAR_AUTH_ON_LOGGED_OUT = 'false';
              console.warn(`Owner-enabled auth reset cleared ${deleted} WhatsApp auth record(s). A fresh pairing will be requested.`);
              pairingCodeRequested = false;
              void recordSpiTechEvent({ eventType: 'connection_changed', scope: 'system', outcome: 'auth_reset', component: 'whatsapp', detail: 'owner_opt_in=true' });
              scheduleReconnect(1500);
            } catch (error) {
              console.error('Could not clear logged-out WhatsApp auth records:', error.message);
              console.error('Automatic re-pairing stopped; saved authentication was not intentionally reset.');
            }
          } else {
            console.error('Automatic auth deletion is disabled. Preserve the current database records; inspect the disconnect and enable WHATSAPP_CLEAR_AUTH_ON_LOGGED_OUT=true only for an intentional re-pair.');
            void recordSpiTechEvent({ eventType: 'connection_changed', scope: 'system', outcome: 'auth_preserved', component: 'whatsapp', detail: 'manual_repair_required' });
          }
          return;
        }

        console.log('Scheduling WhatsApp reconnection...');
        scheduleReconnect();
      }
    });

    currentSock.ev.on('messages.update', (updates) => {
      for (const update of updates || []) {
        const status = update.update?.status;
        if (status !== undefined) {
          const eventType = status >= 4 ? 'message_read' : status >= 3 ? 'message_delivery' : null;
          if (eventType) void recordSpiTechEvent({
            eventType,
            scope: 'system',
            outcome: status >= 4 ? 'read' : 'delivered',
            component: 'whatsapp_receipt'
          });
          console.log('Spytek outgoing message status:', {
            id: update.key?.id,
            status
          });
        }
      }
    });

    currentSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (sock !== currentSock) return;

      const incoming = messages.filter((message) => !message.key?.fromMe);
      const statusUpdates = incoming.filter(isWhatsAppStatusMessage);
      for (const status of statusUpdates) {
        void saveStatusUpdate(status).then((saved) => {
          if (saved) return processStatusInteraction(currentSock, status);
          return null;
        }).catch((error) => {
          console.warn('WhatsApp Status capture/interaction failed:', error.message);
        });
      }

      // Statuses have their own isolated path. Never send them to chat handling,
      // conversation archives, presence updates or automatic read receipts.
      const chatMessages = incoming.filter((message) => !isWhatsAppStatusMessage(message));
      if (type !== 'notify' || chatMessages.length === 0) return;

      lastIncomingMessageAt = new Date().toISOString();

      console.log(
        `WhatsApp delivered ${chatMessages.length} incoming chat message(s).`
      );

      // Dispatch separate chats concurrently. handleMessage applies a per-chat
      // FIFO queue, so messages within each chat stay ordered while a slow
      // owner-only Mine simulation cannot stall the girlfriend's live chat.
      await Promise.all(chatMessages.map(async (message) => {
        void queueCloudMemoryMessage(createIncomingMessageArchiveRecord(message))
          .catch((archiveError) => console.warn('Incoming cloud archive queue failed:', archiveError.message));
        const chatJid = message.key?.remoteJid;
        let presenceStarted = false;
        try {
          // Show that Spytek has started handling the incoming message.
          if (chatJid && typeof currentSock.sendPresenceUpdate === 'function') {
            await currentSock.sendPresenceUpdate('composing', chatJid);
            presenceStarted = true;
          }
          const ownerNumber = String(process.env.OWNER_PHONE_NUMBER || '').replace(/\\D/g, '');
          const ownerChatJid = findOwnerPrivateChatJid(message, ownerNumber);
          if (ownerChatJid) {
            currentSock.spiTechOwnerChatJid = ownerChatJid;
            void recordOwnerActivity().catch((error) => recordRuntimeError('Owner activity update', error));
          }
          await handleMessage(currentSock, message);
        } catch (error) {
          recordRuntimeError('Message handling', error);
        } finally {
          // Mark the message read after Spytek has finished processing it.
          if (message.key?.id && typeof currentSock.readMessages === 'function') {
            try {
              await currentSock.readMessages([message.key]);
              console.info('WhatsApp read receipt sent for incoming message.');
            } catch (receiptError) {
              console.warn('WhatsApp read receipt failed:', receiptError.message);
            }
          }
          if (presenceStarted && chatJid && typeof currentSock.sendPresenceUpdate === 'function') {
            void currentSock.sendPresenceUpdate('paused', chatJid).catch((presenceError) => {
              console.warn('WhatsApp presence reset failed:', presenceError.message);
            });
          }
        }
      }));
    });

    currentSock.ev.on('messaging-history.set', ({ statuses = [] }) => {
      if (sock !== currentSock || !Array.isArray(statuses)) return;
      for (const status of statuses) {
        if (status?.ignore || !isWhatsAppStatusMessage(status)) continue;
        void saveStatusUpdate(status).catch((error) => {
          console.warn('Synced WhatsApp Status capture failed:', error.message);
        });
      }
    });

    currentSock.ev.on('status-mute.update', (update) => {
      if (sock !== currentSock) return;
      void updateStatusMute(update).catch((error) => {
        console.warn('WhatsApp Status mute preference update failed:', error.message);
      });
    });

    currentSock.ev.on('group-participants.update', async (update) => {
      if (sock !== currentSock) return;

      try {
        await handleParticipantUpdate(currentSock, update);
      } catch (error) {
        recordRuntimeError('Group participant update', error);
      }
    });

  } catch (error) {
    recordRuntimeError('WhatsApp startup', error);

    isConnected = false;
    sock = null;
    clearIdleTimers();

    // A rate-limited version source should not be hammered on the normal
    // short reconnect cadence. Wait 15 minutes before trying both live sources again.
    scheduleReconnect(/\b429\b/.test(String(error?.message || '')) ? 15 * 60 * 1000 : null);
  } finally {
    isStarting = false;
  }
}

startWhatsApp();


async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Spytek received ${signal}; shutting down cleanly.`);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  clearInterval(proactiveCheckinTimer);
  clearInterval(mineCheckinTimer);
  clearInterval(mineAppreciationTimer);
  clearInterval(autonomyTimer);
  clearInterval(cloudMemoryTimer);
  clearInterval(ownerGreetingTimer);
  clearInterval(suspensionTimer);
  clearInterval(groupIntelligenceTimer);
  clearInterval(featureAwarenessTimer);
  clearIdleTimers();
  const activeSocket = sock;
  if (activeSocket?.ws && activeSocket.ws.readyState !== 3) {
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 5000);
      activeSocket.ws.once('close', () => {
        clearTimeout(timeout);
        resolve();
      });
      try {
        activeSocket.end?.(new Error(`Process shutdown: ${signal}`));
      } catch (error) {
        console.warn('Spytek socket shutdown warning:', error.message);
        clearTimeout(timeout);
        resolve();
      }
    });
  } else {
    try { activeSocket?.end?.(new Error(`Process shutdown: ${signal}`)); } catch (error) {
      console.warn('Spytek socket shutdown warning:', error.message);
    }
  }
  sock = null;
  isConnected = false;
  if (releaseWhatsAppInstanceLock) {
    const release = releaseWhatsAppInstanceLock;
    releaseWhatsAppInstanceLock = null;
    try {
      await release();
      console.info('Spytek released the exclusive WhatsApp session lock.');
    } catch (error) {
      console.warn('Spytek WhatsApp session lock release warning:', error.message);
    }
  }
  const closeServer = new Promise((resolve) => server.close(() => resolve()));
  const closeTasks = [closeServer, closeStore(), closeDeviceGateway(), closePersonalVaultPool(), closeCloudMemoryPool(), closeResearchKnowledgePool()];
  if (globalThis.spiTechWhatsAppLockPool) {
    const pool = globalThis.spiTechWhatsAppLockPool;
    globalThis.spiTechWhatsAppLockPool = null;
    closeTasks.push(pool.end());
  }
  if (globalThis.spiTechSupabasePool) {
    const pool = globalThis.spiTechSupabasePool;
    globalThis.spiTechSupabasePool = null;
    closeTasks.push(pool.end());
  }
  await Promise.allSettled(closeTasks);
  process.exitCode = 0;
}

process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
process.once('SIGINT', () => { void shutdown('SIGINT'); });
