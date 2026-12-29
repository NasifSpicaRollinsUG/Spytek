import test from 'node:test';
import assert from 'node:assert/strict';
import { isVaultName, isVaultKeyMessage, isOwnerPersonalQuestion, isMineGirlfriendChat, handlePersonalVaultOwnerCommand } from '../src/personal-vault.js';

test('Mine girlfriend identity is matched only against the configured allowlisted number', () => {
  const previous = process.env.MINE_WHATSAPP_NUMBER;
  const previousEnabled = process.env.MINE_ENABLED;
  process.env.MINE_ENABLED = 'true';
  process.env.MINE_WHATSAPP_NUMBER = '+256700123456';
  try {
    assert.equal(isMineGirlfriendChat('256700123456@s.whatsapp.net'), true);
    assert.equal(isMineGirlfriendChat('other@s.whatsapp.net', ['256700123456:3@s.whatsapp.net']), true);
    assert.equal(isMineGirlfriendChat('256700999999@s.whatsapp.net'), false);
  } finally {
    if (previous === undefined) delete process.env.MINE_WHATSAPP_NUMBER;
    else process.env.MINE_WHATSAPP_NUMBER = previous;
    if (previousEnabled === undefined) delete process.env.MINE_ENABLED;
    else process.env.MINE_ENABLED = previousEnabled;
  }
});

test('vault names are three independent supported compartments', () => {
  assert.equal(isVaultName('nursery'), true);
  assert.equal(isVaultName('secondary'), true);
  assert.equal(isVaultName('primary'), true);
  assert.equal(isVaultName('master'), false);
  assert.equal(isVaultName('all'), false);
});

test('vault access keys must use the generated fixed-length format', () => {
  assert.equal(isVaultKeyMessage('sv_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef'), true);
  assert.equal(isVaultKeyMessage('sv_short'), false);
  assert.equal(isVaultKeyMessage('sv_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef extra'), false);
  assert.equal(isVaultKeyMessage(''), false);
});

test('recognizes personal questions that must not fall through to general AI', () => {
  assert.equal(isOwnerPersonalQuestion('What is his favourite song?'), true);
  assert.equal(isOwnerPersonalQuestion('What is his email address?'), true);
  assert.equal(isOwnerPersonalQuestion('What does he do for work?'), true);
  assert.equal(isOwnerPersonalQuestion('Who is Spica?'), true);
  assert.equal(isOwnerPersonalQuestion('Tell me about Spica.'), true);
  assert.equal(isOwnerPersonalQuestion("What's Nasif's full name?"), true);
  assert.equal(isOwnerPersonalQuestion('Tell me everything you know about Golooba Nasif.'), true);
  assert.equal(isOwnerPersonalQuestion('What does Nasif like?'), true);
  assert.equal(isOwnerPersonalQuestion('What Nasif likes?'), true);
  assert.equal(isOwnerPersonalQuestion('What does Nasif enjoy?'), true);
  assert.equal(isOwnerPersonalQuestion('What are his values?'), true);
  assert.equal(isOwnerPersonalQuestion('Is he loyal?'), true);
  assert.equal(isOwnerPersonalQuestion('How does he handle difficult days?'), true);
  assert.equal(isOwnerPersonalQuestion('Tell me about my boyfriend.'), true);
  assert.equal(isOwnerPersonalQuestion('Can I talk to Spica?'), false);
  assert.equal(isOwnerPersonalQuestion('How is the weather today?'), false);
});

test('vault manager exposes password change and generation commands', async () => {
  const messages = [];
  const sock = { sendMessage: async (_jid, message) => messages.push(message.text) };
  assert.equal(await handlePersonalVaultOwnerCommand(sock, 'owner@s.whatsapp.net', 'vault help'), true);
  assert.match(messages[0], /!vault password change/);
  assert.match(messages[0], /!vault password generate/);
});

test('vault password change rejects weak passwords before touching vault storage', async () => {
  const messages = [];
  const sock = { sendMessage: async (_jid, message) => messages.push(message.text) };
  assert.equal(await handlePersonalVaultOwnerCommand(sock, 'owner@s.whatsapp.net', 'vault password change nursery | short'), true);
  assert.match(messages[0], /12–128 printable ASCII characters/);
});


test('vault help explains that Mine Personal Archive is a separate copy', async () => {
  const messages = [];
  const sock = { sendMessage: async (_jid, message) => messages.push(message.text) };
  assert.equal(await handlePersonalVaultOwnerCommand(sock, 'owner@s.whatsapp.net', 'vault help'), true);
  assert.match(messages[0], /copy-to-mine/);
  assert.match(messages[0], /mine-archive list/);
  assert.match(messages[0], /without removing the originals/);
});

test('Mine archive copy uses the existing Mine archive key without a second secret', async () => {
  const previousPersonal = process.env.MINE_PERSONAL_ARCHIVE_ENCRYPTION_KEY;
  const previousMine = process.env.MINE_ARCHIVE_ENCRYPTION_KEY;
  delete process.env.MINE_PERSONAL_ARCHIVE_ENCRYPTION_KEY;
  delete process.env.MINE_ARCHIVE_ENCRYPTION_KEY;
  const messages = [];
  const sock = { sendMessage: async (_jid, message) => messages.push(message.text) };
  try {
    assert.equal(await handlePersonalVaultOwnerCommand(sock, 'owner@s.whatsapp.net', 'vault copy-to-mine'), true);
    assert.match(messages[0], /MINE_ARCHIVE_ENCRYPTION_KEY/);
    assert.doesNotMatch(messages[0], /MINE_PERSONAL_ARCHIVE_ENCRYPTION_KEY/);
  } finally {
    if (previousPersonal === undefined) delete process.env.MINE_PERSONAL_ARCHIVE_ENCRYPTION_KEY;
    else process.env.MINE_PERSONAL_ARCHIVE_ENCRYPTION_KEY = previousPersonal;
    if (previousMine === undefined) delete process.env.MINE_ARCHIVE_ENCRYPTION_KEY;
    else process.env.MINE_ARCHIVE_ENCRYPTION_KEY = previousMine;
  }
});
