import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWhatsAppLockConnectionString } from './whatsapp-instance-lock.js';

test('prefers the dedicated direct WhatsApp lock connection', () => {
  const direct = 'postgresql://user:pass@ep-example.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  const pooled = 'postgresql://user:pass@ep-example-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  assert.equal(resolveWhatsAppLockConnectionString(direct, pooled), direct);
});

test('accepts a direct DATABASE_URL when no dedicated lock URL is supplied', () => {
  const direct = 'postgres://user:pass@db.example.test/neondb';
  assert.equal(resolveWhatsAppLockConnectionString('', direct), direct);
});

test('rejects Neon transaction-pooler URLs for session-level advisory locks', () => {
  const pooled = 'postgresql://user:pass@ep-example-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  assert.throws(() => resolveWhatsAppLockConnectionString('', pooled), /direct Neon connection/);
});

test('rejects malformed lock connection strings', () => {
  assert.throws(() => resolveWhatsAppLockConnectionString('not-a-url', ''), /PostgreSQL connection string/);
});
