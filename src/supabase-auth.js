import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

let authWriteQueue = Promise.resolve();
const observedPools = new WeakSet();

const RETRYABLE_DATABASE_ERRORS = new Set([
  '08000', '08003', '08006', '08001', '08004',
  '57P01', '57P02', '57P03',
  'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE'
]);

function isRetryableDatabaseError(error) {
  return RETRYABLE_DATABASE_ERRORS.has(String(error?.code || '').toUpperCase())
    || /connection terminated unexpectedly|timeout expired|connection timed out/i.test(String(error?.message || ''));
}

async function queryWithRetry(pool, sql, parameters = [], { attempts = 3, baseDelayMs = 200 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await pool.query(sql, parameters);
    } catch (error) {
      lastError = error;
      if (!isRetryableDatabaseError(error) || attempt === attempts - 1) throw error;
      const delayMs = baseDelayMs * (2 ** attempt);
      console.warn(`WhatsApp auth database transient failure; retrying query (${attempt + 1}/${attempts - 1}) after ${delayMs}ms.`, error.code || 'unknown');
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}
function serializeAuthWrite(operation) {
  const result = authWriteQueue.then(operation);
  authWriteQueue = result.catch(() => {});
  return result;
}

/**
 * Supabase-backed Baileys auth storage.
 * Table: public.whatsapp_auth(id TEXT PRIMARY KEY, value JSONB NOT NULL).
 * IDs mirror Baileys multi-file auth filenames for one-time migration.
 */
export async function useSupabaseAuthState(pool, folder = './auth_info') {
  if (pool && typeof pool.on === 'function' && !observedPools.has(pool)) {
    observedPools.add(pool);
    // pg emits idle-client errors on the pool. Keep these observable without
    // allowing an unhandled EventEmitter error to terminate the process.
    pool.on('error', (error) => {
      console.warn('WhatsApp auth PostgreSQL idle-client error:', error?.code || 'unknown');
    });
  }

  const safeId = (file) => file.replace(/\//g, '__').replace(/:/g, '-');

  const readData = async (file) => {
    // Signal key reads must not overtake writes already queued by Baileys.
    // This gives the custom store read-after-write consistency across concurrent events.
    await authWriteQueue;
    const result = await queryWithRetry(pool, 'SELECT value FROM public.whatsapp_auth WHERE id = $1', [safeId(file)]);
    if (!result.rows.length) return null;
    return JSON.parse(JSON.stringify(result.rows[0].value), BufferJSON.reviver);
  };

  const writeData = (file, value) => serializeAuthWrite(async () => {
    const id = safeId(file);
    if (value == null) {
      await queryWithRetry(pool, 'DELETE FROM public.whatsapp_auth WHERE id = $1', [id]);
      return;
    }
    const serialized = JSON.stringify(value, BufferJSON.replacer);
    await queryWithRetry(pool,
      'INSERT INTO public.whatsapp_auth (id, value, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()',
      [id, serialized]
    );
  });

  // Fail startup if the expected table or database permissions are unavailable.
  await queryWithRetry(pool, 'SELECT id FROM public.whatsapp_auth LIMIT 1');
  let creds = await readData('creds.json');

  // On first DB-backed startup, preserve any existing local Render auth files.
  // Never overwrite an already-present Supabase session.
  if (!creds) {
    try {
      const files = await readdir(folder);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const raw = await readFile(path.join(folder, file), 'utf8');
        const value = JSON.parse(raw, BufferJSON.reviver);
        await writeData(file, value);
      }
      creds = await readData('creds.json');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  if (!creds) {
    creds = initAuthCreds();
    await writeData('creds.json', creds);
  }

  const keys = {
    get: async (type, ids) => {
      // Baileys may request hundreds of Signal/app-state keys in one batch.
      // Reading each key with its own SELECT overwhelms the small Render
      // Postgres pool, causing key-read timeouts and downstream app-state
      // decryption failures. Fetch the whole batch in one round trip instead.
      await authWriteQueue;
      const requested = [...new Set(ids)];
      const databaseIds = requested.map((id) => safeId(type + '-' + id + '.json'));
      const result = databaseIds.length
        ? await queryWithRetry(pool,
          'SELECT id, value FROM public.whatsapp_auth WHERE id = ANY($1::text[])',
          [databaseIds]
        )
        : { rows: [] };
      const valuesByDatabaseId = new Map(
        result.rows.map((row) => [row.id, row.value])
      );
      const data = {};
      for (const id of requested) {
        const databaseId = safeId(type + '-' + id + '.json');
        const stored = valuesByDatabaseId.get(databaseId);
        let value = stored == null
          ? null
          : JSON.parse(JSON.stringify(stored), BufferJSON.reviver);
        if (type === 'app-state-sync-key' && value) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value);
        }
        data[id] = value;
      }
      return data;
    },
    set: async (data) => {
      const tasks = [];
      for (const category in data) {
        for (const id in data[category]) {
          tasks.push(writeData(category + '-' + id + '.json', data[category][id]));
        }
      }
      await Promise.all(tasks);
    }
  };

  return { state: { creds, keys }, saveCreds: () => writeData('creds.json', creds) };
}

/**
 * Remove only the saved Baileys auth records after WhatsApp explicitly
 * reports the session as logged out. The table is dedicated to this bot's
 * WhatsApp auth state; the table itself and its schema remain untouched.
 */
export async function clearSupabaseAuthState(pool) {
  // Serialize the destructive reset behind every pending credential write. This
  // prevents an in-flight creds/key update from racing with a session reset.
  return serializeAuthWrite(async () => {
    const result = await queryWithRetry(pool, 'DELETE FROM public.whatsapp_auth');
    return result.rowCount ?? 0;
  });
}
