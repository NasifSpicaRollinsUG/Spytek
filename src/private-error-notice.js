const lastNoticeAtByChat = new Map();

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_TRACKED_CHATS = 1000;

/**
 * Suppress repeated exception notices to one WhatsApp chat while a dependency
 * is unavailable. This is a bounded user-notice throttle, not a retry lock.
 */
export function shouldSendPrivateProcessingErrorNotice(chatId, {
  now = Date.now(),
  cooldownMs = DEFAULT_COOLDOWN_MS
} = {}) {
  const key = String(chatId || '').trim();
  if (!key) return false;

  const timestamp = Number(now);
  const cooldown = Math.max(0, Number(cooldownMs) || 0);
  const previous = lastNoticeAtByChat.get(key);
  if (Number.isFinite(previous) && timestamp - previous < cooldown) return false;

  lastNoticeAtByChat.set(key, timestamp);
  while (lastNoticeAtByChat.size > MAX_TRACKED_CHATS) {
    lastNoticeAtByChat.delete(lastNoticeAtByChat.keys().next().value);
  }
  return true;
}

export function clearPrivateProcessingErrorNoticesForTests() {
  lastNoticeAtByChat.clear();
}
