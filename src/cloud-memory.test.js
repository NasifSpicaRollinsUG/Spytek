import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCloudMemoryRecallTerms, decryptCloudMemoryBytes, encryptCloudMemoryBytes, expandCloudMemoryMatches, extractCloudMemoryText, parseCloudMemoryKey,
  createIncomingMessageArchiveRecord, createOutgoingMessageArchiveRecord, resolveCloudMemoryStorageConfig, getCloudMemoryConfigurationStatus, isCloudMemoryQueueAvailable, getCloudMemoryArchiveLimitBytes, TIGRIS_FREE_TIER
} from './cloud-memory.js';

test('private recall term indexing remains available with or without an HMAC key', () => {
  const unkeyed = createCloudMemoryRecallTerms('Meeting tomorrow at ten', null);
  const keyed = createCloudMemoryRecallTerms('Meeting tomorrow at ten', Buffer.alloc(32, 4));
  assert.equal(unkeyed.length, 4);
  assert.equal(keyed.length, 4);
  assert.ok(unkeyed.every((term) => /^[a-f0-9]{64}$/.test(term)));
  assert.ok(keyed.every((term) => /^[a-f0-9]{64}$/.test(term)));
  assert.notDeepEqual(unkeyed, keyed);
});
test('extracts full text and captions from WhatsApp messages', () => {
  assert.equal(extractCloudMemoryText({ conversation: 'Preserve every original word.' }), 'Preserve every original word.');
  assert.equal(extractCloudMemoryText({ imageMessage: { caption: 'A photo caption' } }), 'A photo caption');
});
test('incoming group record preserves identity, message ID and timestamp', () => {
  const record = createIncomingMessageArchiveRecord({
    key: { remoteJid: '120363000000000000@g.us', participant: '256700000001@s.whatsapp.net', id: 'MSG-1' },
    pushName: 'Sarah', messageTimestamp: 1796726142, message: { conversation: 'Meeting tomorrow at 10.' }
  });
  assert.equal(record.scope, 'group');
  assert.equal(record.senderName, 'Sarah');
  assert.equal(record.senderId, '256700000001@s.whatsapp.net');
  assert.equal(record.messageId, 'MSG-1');
  assert.equal(record.timestamp, new Date(1796726142 * 1000).toISOString());
  assert.equal(record.text, 'Meeting tomorrow at 10.');
});
test('private messages are classified separately and broadcasts are excluded', () => {
  assert.equal(createIncomingMessageArchiveRecord({ key: { remoteJid: '256700000001@s.whatsapp.net' }, message: { conversation: 'Hi' } }).scope, 'private');
  assert.equal(createIncomingMessageArchiveRecord({ key: { remoteJid: 'status@broadcast' } }), null);
});
test('outgoing replies are archived and status broadcasts are excluded', () => {
  const record = createOutgoingMessageArchiveRecord({ recipient: '120363000000000000@g.us', ownJid: '256700000099@s.whatsapp.net', sent: { key: { id: 'OUT-1' } }, payload: { text: 'I remember.' } });
  assert.equal(record.direction, 'outgoing');
  assert.equal(record.senderName, 'Spi_tech');
  assert.equal(record.text, 'I remember.');
  assert.equal(createOutgoingMessageArchiveRecord({ recipient: 'status@broadcast', payload: { text: 'status' } }), null);
});


test('R2 config accepts the existing Cloudflare account ID and explicit provider selection', () => {
  const env = {
    CLOUD_MEMORY_PROVIDER: 'r2',
    CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
    CLOUDFLARE_R2_ACCESS_KEY_ID: 'r2-access-key',
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'r2-secret-key',
    CLOUDFLARE_R2_BUCKET: 'spi-tech-memory'
  };
  const config = resolveCloudMemoryStorageConfig(env);
  assert.equal(config.provider, 'r2');
  assert.equal(config.endpoint.origin, 'https://' + 'a'.repeat(32) + '.r2.cloudflarestorage.com');
  assert.equal(config.bucket, 'spi-tech-memory');
  assert.equal(config.region, 'auto');
});

test('explicit R2 selection overrides legacy generic S3 provider detection', () => {
  const env = {
    CLOUD_MEMORY_PROVIDER: 'r2',
    CLOUD_MEMORY_S3_ENDPOINT: 'https://legacy-storage.example',
    CLOUD_MEMORY_S3_ACCESS_KEY_ID: 'legacy-access',
    CLOUD_MEMORY_S3_SECRET_ACCESS_KEY: 'legacy-secret',
    CLOUD_MEMORY_S3_BUCKET: 'legacy-bucket',
    CLOUDFLARE_ACCOUNT_ID: 'b'.repeat(32),
    CLOUDFLARE_R2_ACCESS_KEY_ID: 'r2-access',
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'r2-secret',
    CLOUDFLARE_R2_BUCKET: 'spi-tech-memory'
  };
  assert.equal(resolveCloudMemoryStorageConfig(env).provider, 'r2');
});


test('Cloud Memory diagnostic reports missing R2 fields without revealing secret values', () => {
  const status = getCloudMemoryConfigurationStatus({
    CLOUD_MEMORY_PROVIDER: 'r2',
    CLOUDFLARE_ACCOUNT_ID: 'c'.repeat(32),
    DATABASE_URL: 'postgres://example.invalid/db'
  });
  assert.equal(status.configured, false);
  assert.equal(status.provider, 'r2');
  assert.deepEqual(status.missing, ['CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_BUCKET']);
  assert.equal(JSON.stringify(status).includes('example.invalid'), false);
});


test('Cloud Memory staging availability depends on the database, not object-storage credentials', () => {
  const env = {
    DATABASE_URL: 'postgres://example.invalid/db',
  };
  assert.equal(isCloudMemoryQueueAvailable(env), true);
  assert.equal(isCloudMemoryQueueAvailable({ DATABASE_URL: env.DATABASE_URL }), true);
  assert.equal(isCloudMemoryQueueAvailable({}), false);
});

test('Tigris archive cap and monthly request limits preserve free-tier headroom', () => {
  assert.equal(TIGRIS_FREE_TIER.storageBytes, 5 * 1024 ** 3);
  assert.equal(TIGRIS_FREE_TIER.classARequests, 10000);
  assert.equal(TIGRIS_FREE_TIER.classBRequests, 100000);
  assert.equal(TIGRIS_FREE_TIER.classASafetyLimit, 8000);
  assert.equal(TIGRIS_FREE_TIER.classBSafetyLimit, 80000);
  assert.equal(getCloudMemoryArchiveLimitBytes({ CLOUD_MEMORY_PROVIDER: 'tigris' }), 3.5 * 1024 ** 3);
  assert.equal(getCloudMemoryArchiveLimitBytes({ CLOUD_MEMORY_PROVIDER: 'tigris', CLOUD_MEMORY_MAX_ARCHIVE_BYTES: String(4.8 * 1024 ** 3) }), 3.5 * 1024 ** 3);
  assert.equal(getCloudMemoryArchiveLimitBytes({ CLOUD_MEMORY_PROVIDER: 'tigris', CLOUD_MEMORY_MAX_ARCHIVE_BYTES: String(2 * 1024 ** 3) }), 2 * 1024 ** 3);
  assert.equal(getCloudMemoryArchiveLimitBytes({ CLOUD_MEMORY_PROVIDER: 'r2' }), 4500000000);
});

test('Tigris recall expands a matched assistant question to its adjacent user answer', () => {
  const records = [
    { archiveId: '1', scope: 'private', direction: 'outgoing', messageId: '1', timestamp: '2027-01-01T17:28:00.000Z', text: "Who's your favorite wrestler?" },
    { archiveId: '2', scope: 'private', direction: 'incoming', messageId: '2', timestamp: '2027-01-01T17:29:00.000Z', text: 'Seth Rollins' },
    { archiveId: '3', scope: 'private', direction: 'outgoing', messageId: '3', timestamp: '2027-01-01T17:30:00.000Z', text: 'He is elite in the ring.' },
    { archiveId: '4', scope: 'private', direction: 'incoming', messageId: '4', timestamp: '2027-01-01T17:31:00.000Z', text: 'I like his wrestling style.' }
  ];
  const candidates = records.map((record) => ({ record, score: /favorite wrestler/i.test(record.text) ? 2 : 0 }));
  const matches = candidates.filter((item) => item.score > 0);
  const expanded = expandCloudMemoryMatches({ candidates, matches, limit: 1 });
  assert.deepEqual(expanded.map((record) => record.text), [
    "Who's your favorite wrestler?", 'Seth Rollins', 'He is elite in the ring.'
  ]);
});

test('legacy STM1 Tigris archive encryption remains readable when the original key is restored', () => {
  const key = Buffer.alloc(32, 7);
  const encrypted = encryptCloudMemoryBytes(Buffer.from('legacy conversation'), key);
  assert.equal(encrypted.subarray(0, 4).toString(), 'STM1');
  assert.equal(decryptCloudMemoryBytes(encrypted, key).toString(), 'legacy conversation');
  assert.equal(parseCloudMemoryKey(key.toString('hex')).length, 32);
  assert.equal(parseCloudMemoryKey(key.toString('base64')).length, 32);
  assert.throws(() => decryptCloudMemoryBytes(encrypted, null), /original 32-byte CLOUD_MEMORY_ENCRYPTION_KEY/);
});
