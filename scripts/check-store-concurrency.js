import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { addVaultRecord, listVaultRecords, copyVaultRecordsToMinePersonalArchive, listMinePersonalArchiveRecords, removeVaultRecord, closePersonalVaultPool } from '../src/personal-vault.js';
import { queueCloudMemoryMessage, closeCloudMemoryPool } from '../src/cloud-memory.js';
import { createEmptyHumanMirrorState, createEmptyHumanMirrorSelfModel, hashHumanMirrorScope, mergeHumanMirrorUpdate, mergeHumanMirrorSelfModelUpdate } from '../src/human-mirror-state.js';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required for the cross-instance store concurrency check.');
}

const suffix = randomBytes(6).toString('hex');
const verificationPool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
// Start from the previous production table shapes to verify additive migration.
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_mine_archive (
  id text PRIMARY KEY, conversation_id text NOT NULL,
  persona text NOT NULL CHECK (persona IN ('girlfriend', 'test')),
  direction text NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
  message_id text NOT NULL, message_at timestamptz NOT NULL,
  ciphertext bytea NOT NULL, nonce bytea, auth_tag bytea,
  size_bytes bigint NOT NULL DEFAULT 0, media_mime text, media_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, message_id, direction)
)`);
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_human_mirror_state (
  scope_hash text PRIMARY KEY, encrypted_state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
)`);
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_private_vault_records (
  id text PRIMARY KEY, vault text NOT NULL CHECK (vault IN ('nursery','secondary','primary')),
  ciphertext bytea NOT NULL, nonce bytea NOT NULL, auth_tag bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`);
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_mine_personal_archive (
  id text PRIMARY KEY, source_vault text NOT NULL CHECK (source_vault IN ('nursery','secondary','primary')),
  source_record_id text NOT NULL, ciphertext bytea NOT NULL, nonce bytea NOT NULL,
  auth_tag bytea NOT NULL, copied_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_vault, source_record_id)
)`);
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_pending (
  id text PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('group','private')),
  conversation_hash text NOT NULL, message_at timestamptz NOT NULL, ciphertext bytea NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending','claimed')), claimed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
)`);
await verificationPool.query(`CREATE TABLE IF NOT EXISTS public.spi_tech_cloud_memory_recall (
  id text PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('group','private')),
  conversation_hash text NOT NULL, message_at timestamptz NOT NULL,
  terms text[] NOT NULL DEFAULT '{}', ciphertext bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
)`);
const [storeA, storeB] = await Promise.all([
  import(`../src/store.js?store-instance=a-${suffix}`),
  import(`../src/store.js?store-instance=b-${suffix}`)
]);
const groupId = `db-concurrency-${suffix}@g.us`;
const expected = 100;
const archiveMessageId = `archive-${suffix}`;
const humanMirrorScope = `private:human-mirror-concurrency-${suffix}`;
const humanMirrorScopeHash = hashHumanMirrorScope(humanMirrorScope, process.env.DATABASE_URL);
const selfModelScope = 'self:mine:integration:' + suffix;
const selfModelScopeHash = hashHumanMirrorScope(selfModelScope, process.env.DATABASE_URL);
const usageDayKey = '2099-12-31';
const usageCategory = 'background_concurrency_' + suffix;
let archiveId = null;
let vaultRecordId = null;
let cloudMemoryId = null;

try {
  await storeA.resetGroupData(groupId);
  await Promise.all(Array.from({ length: expected }, (_, index) => {
    const store = index % 2 === 0 ? storeA : storeB;
    return store.updateGroup(groupId, (group) => {
      group.concurrencyCheckCount = (group.concurrencyCheckCount || 0) + 1;
      return group;
    });
  }));

  const finalGroup = await storeA.getGroup(groupId);
  assert.equal(
    finalGroup.concurrencyCheckCount,
    expected,
    'Concurrent writes from independent store instances must not overwrite one another.'
  );
  console.log(`PostgreSQL cross-instance store check passed: ${expected} updates were preserved.`);

  const budgetLimit = 7;
  const usageReservations = await Promise.all(Array.from({ length: 24 }, (_, index) => {
    const store = index % 2 === 0 ? storeA : storeB;
    return store.reserveAIUsageRequest({
      dayKey: usageDayKey,
      category: usageCategory,
      provider: 'groq',
      dailyLimit: budgetLimit
    });
  }));
  assert.equal(usageReservations.filter((item) => item.allowed).length, budgetLimit,
    'A shared background AI budget must be enforced atomically across independent store instances.');
  const usageStored = await verificationPool.query(
    'SELECT request_count FROM public.spi_tech_ai_usage_daily WHERE usage_day = $1::date AND category = $2 AND provider = $3',
    [usageDayKey, 'background_total', 'all']
  );
  assert.equal(Number(usageStored.rows[0]?.request_count), budgetLimit);
  await storeA.recordAIUsageOutcome({
    dayKey: usageDayKey, category: usageCategory, provider: 'groq',
    success: true, promptCharacters: 120, promptTokens: 30, completionTokens: 15, totalTokens: 45
  });
  const usageOutcome = await verificationPool.query(
    'SELECT success_count, prompt_tokens, completion_tokens, total_tokens FROM public.spi_tech_ai_usage_daily WHERE usage_day = $1::date AND category = $2 AND provider = $3',
    [usageDayKey, usageCategory, 'groq']
  );
  assert.equal(Number(usageOutcome.rows[0]?.success_count), 1);
  assert.equal(Number(usageOutcome.rows[0]?.prompt_tokens), 30);
  assert.equal(Number(usageOutcome.rows[0]?.completion_tokens), 15);
  assert.equal(Number(usageOutcome.rows[0]?.total_tokens), 45);
  console.log('PostgreSQL AI usage ledger check passed: cross-instance background reservations enforce the shared daily cap and persist token usage.');

  const mirrorUpdates = 24;
  await Promise.all(Array.from({ length: mirrorUpdates }, (_, index) => {
    const store = index % 2 === 0 ? storeA : storeB;
    return store.updateHumanMirrorState(humanMirrorScope, (previous) => {
      const state = mergeHumanMirrorUpdate(previous || createEmptyHumanMirrorState(), {
        communicationStyle: ['concise'],
        observations: [{ category: 'preference', value: 'prefers concise replies', evidence: 'explicit', confidence: 0.95 }]
      });
      return state;
    });
  }));
  const mirrorState = await storeB.getHumanMirrorState(humanMirrorScope);
  assert.equal(mirrorState.interactionCount, mirrorUpdates, 'Concurrent Human Mirror writes must not overwrite experience updates.');
  assert.equal(mirrorState.observations[0]?.value, 'prefers concise replies');
  const storedMirror = await verificationPool.query(
    'SELECT scope_hash, state_payload::text AS state_payload FROM public.spi_tech_human_mirror_state WHERE scope_hash = $1',
    [humanMirrorScopeHash]
  );
  assert.equal(storedMirror.rowCount, 1);
  assert.equal(storedMirror.rows[0].scope_hash.includes('human-mirror-concurrency'), false);
  assert.equal(storedMirror.rows[0].state_payload.includes('prefers concise replies'), true);
  console.log('PostgreSQL Human Mirror check passed: concurrent experience updates survived cross-instance reads in plaintext JSON.');

  await storeA.updateHumanMirrorState(selfModelScope, (previous) => mergeHumanMirrorSelfModelUpdate(
    previous || createEmptyHumanMirrorSelfModel(),
    { interests: [{ topic: 'systems design', reason: 'independent exploration', evidenceBasis: 'reasoned integration test', sourceType: 'reasoned', confidence: 0.84 }] }
  ));
  const mineSelfModel = await storeB.getHumanMirrorState(selfModelScope);
  assert.equal(mineSelfModel.interests[0]?.topic, 'systems design');
  assert.equal(mineSelfModel.observations, undefined, 'Self-model records must not be normalized as user-memory records.');
  const storedSelfModel = await verificationPool.query(
    'SELECT state_payload::text AS state_payload FROM public.spi_tech_human_mirror_state WHERE scope_hash = $1',
    [selfModelScopeHash]
  );
  assert.equal(storedSelfModel.rowCount, 1);
  assert.match(storedSelfModel.rows[0].state_payload, /systems design/);
  console.log('PostgreSQL persona self-model check passed: Mine self-model schema survives independent store reads.');
  assert.equal(await storeA.clearHumanMirrorState(selfModelScope), true);
  assert.equal(await storeB.getHumanMirrorState(selfModelScope), null);
  console.log('PostgreSQL personalization deletion check passed: scoped self-model records can be cleared.');


  const archiveWrite = await storeA.archiveMineMessage({
    conversationId: `mine:test:${suffix}`,
    persona: 'test',
    direction: 'incoming',
    messageId: archiveMessageId,
    timestamp: new Date(),
    content: 'private archive integration test',
    messageType: 'image',
    rawMessage: { imageMessage: { caption: 'private archive integration test' } },
    media: { mimeType: 'image/png', fileName: 'test.png', bytes: Buffer.from('mine-private-media-bytes') }
  });
  assert.equal(archiveWrite.saved, true, 'A new Mine archive message should be inserted once.');
  archiveId = archiveWrite.id;

  const stored = await verificationPool.query(
    'SELECT payload::text AS payload FROM public.spi_tech_mine_archive WHERE id = $1',
    [archiveId]
  );
  assert.equal(stored.rowCount, 1);
  assert.equal(
    stored.rows[0].payload.includes('private archive integration test'),
    true,
    'Mine archive payloads are intentionally stored as plaintext JSON.'
  );

  const archivedMessages = await storeB.listMineArchiveMessages({ persona: 'test', limit: 10 });
  const archivedMessage = archivedMessages.find((item) => item.id === archiveId);
  assert.ok(archivedMessage, 'A separate store instance must be able to read the archive.');
  assert.equal(archivedMessage.content, 'private archive integration test');
  assert.equal(archivedMessage.media.bytes, Buffer.byteLength('mine-private-media-bytes'));
  assert.deepEqual(archivedMessage.rawMessage, { imageMessage: { caption: 'private archive integration test' } });

  const recoveredMedia = await storeB.getMineArchiveMedia(archiveId);
  assert.equal(recoveredMedia.bytes.toString(), 'mine-private-media-bytes');
  assert.equal(recoveredMedia.mimeType, 'image/png');
  console.log('PostgreSQL Mine archive check passed: plaintext message payload, raw message data and media survived cross-instance read.');

  const deleted = await storeB.deleteMineArchiveMessages([archiveId]);
  assert.equal(deleted, 1, 'Selective archive deletion should remove the selected message.');
  const afterDelete = await storeA.listMineArchiveMessages({ persona: 'test', limit: 10 });
  assert.equal(afterDelete.some((item) => item.id === archiveId), false);
  console.log('PostgreSQL Mine archive deletion check passed.');

  const cloudConversationId = 'private:cloud-memory-concurrency-' + suffix;
  const cloudRecord = {
    scope: 'private', conversationId: cloudConversationId, direction: 'incoming',
    senderId: 'sender-test', senderName: 'Test', messageId: 'cloud-' + suffix,
    timestamp: new Date().toISOString(), text: 'plaintext cloud memory integration test',
    messageType: 'text'
  };
  assert.equal(await queueCloudMemoryMessage(cloudRecord), true);
  const cloudStored = await verificationPool.query(
    'SELECT id, payload::text AS payload FROM public.spi_tech_cloud_memory_pending WHERE conversation_hash = $1',
    [createHash('sha256').update(cloudConversationId.toLowerCase()).digest('hex')]
  );
  assert.equal(cloudStored.rowCount, 1);
  cloudMemoryId = cloudStored.rows[0].id;
  assert.equal(cloudStored.rows[0].payload.includes('plaintext cloud memory integration test'), true);
  const recallStored = await verificationPool.query('SELECT payload::text AS payload FROM public.spi_tech_cloud_memory_recall WHERE id = $1', [cloudMemoryId]);
  assert.equal(recallStored.rows[0].payload.includes('plaintext cloud memory integration test'), true);
  console.log('PostgreSQL Cloud Memory check passed: pending and fast-recall records use plaintext JSON payloads.');

  const vaultRecord = await addVaultRecord('nursery', 'concurrency-test-' + suffix, ['vault test phrase'], 'plaintext vault integration test');
  vaultRecordId = vaultRecord.id;
  const vaultRecords = await listVaultRecords('nursery');
  assert.ok(vaultRecords.some((item) => item.id === vaultRecordId && item.label === vaultRecord.label));
  const vaultCopy = await copyVaultRecordsToMinePersonalArchive();
  assert.equal(vaultCopy.copied, 1);
  const minePersonalRecords = await listMinePersonalArchiveRecords();
  assert.ok(minePersonalRecords.some((item) => item.label === vaultRecord.label));
  const vaultStored = await verificationPool.query('SELECT record_data::text AS record_data FROM public.spi_tech_private_vault_records WHERE id = $1', [vaultRecordId]);
  assert.equal(vaultStored.rows[0].record_data.includes('plaintext vault integration test'), true);
  console.log('PostgreSQL Personal Vault check passed: plaintext records copied to Mine Personal Archive.');
} finally {
  if (archiveId) await storeA.deleteMineArchiveMessages([archiveId]).catch(() => {});
  if (cloudMemoryId) {
    await verificationPool.query('DELETE FROM public.spi_tech_cloud_memory_pending WHERE id = $1', [cloudMemoryId]).catch(() => {});
    await verificationPool.query('DELETE FROM public.spi_tech_cloud_memory_recall WHERE id = $1', [cloudMemoryId]).catch(() => {});
  }
  if (vaultRecordId) {
    await removeVaultRecord('nursery', 'concurrency-test-' + suffix).catch(() => {});
    await verificationPool.query('DELETE FROM public.spi_tech_mine_personal_archive WHERE source_record_id = $1', [vaultRecordId]).catch(() => {});
  }
  await verificationPool.query('DELETE FROM public.spi_tech_human_mirror_state WHERE scope_hash = ANY($1::text[])', [[humanMirrorScopeHash, selfModelScopeHash]]).catch(() => {});
  await verificationPool.query('DELETE FROM public.spi_tech_ai_usage_daily WHERE usage_day = $1::date AND category IN ($2, \'background_total\')', [usageDayKey, usageCategory]).catch(() => {});
  await storeA.resetGroupData(groupId);
  await Promise.all([storeA.closeStore(), storeB.closeStore(), closePersonalVaultPool(), closeCloudMemoryPool(), verificationPool.end()]);
}
