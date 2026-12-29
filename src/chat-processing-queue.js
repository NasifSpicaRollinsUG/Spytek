const chatQueues = new Map();

/**
 * Serialize work for one chat without coupling it to other chats.
 * Rejected work is swallowed only for queue continuation; the caller still
 * receives the original rejection from its own task.
 */
export function runInChatQueue(chatId, task) {
  if (typeof task !== 'function') throw new TypeError('Chat queue task must be a function.');
  const key = String(chatId || '').trim() || '__unknown_chat__';
  const previous = chatQueues.get(key) || Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  chatQueues.set(key, current);
  return current.finally(() => {
    if (chatQueues.get(key) === current) chatQueues.delete(key);
  });
}
