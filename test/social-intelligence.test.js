import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('social intelligence resolves the same person across groups and private chats without sharing group content', async () => {
  const cwd = process.cwd();
  const databaseUrl = process.env.DATABASE_URL;
  const temp = await mkdtemp(join(tmpdir(), 'spi-social-intelligence-'));
  process.env.DATABASE_URL = '';
  process.chdir(temp);
  try {
    const group = await import('../src/group-intelligence.js?social=' + Date.now());
    const social = await import('../src/social-intelligence.js?social=' + Date.now());
    const aliases = ['256700000001@s.whatsapp.net', '100000000001@lid'];
    await group.syncGroupRoster('alpha@g.us', [{ id: aliases[0], lid: aliases[1], notify: 'Amina' }]);
    await group.syncGroupRoster('beta@g.us', [{ id: aliases[0], lid: aliases[1], notify: 'Amina' }]);
    const { updateGroup } = await import('../src/store.js');
    await updateGroup('alpha@g.us', (current) => ({ ...current, subject: 'Friends Circle' }));
    await updateGroup('beta@g.us', (current) => ({ ...current, subject: 'Weekend Plans' }));

    const profile = await social.getMemberSocialProfile([aliases[1]]);
    assert.equal(profile.displayName, 'Amina');
    assert.equal(profile.groups.length, 2);
    assert.equal(profile.facts.length, 0);

    assert.equal(await social.recordMemberProfileFact([aliases[0]], {
      category: 'interest', value: 'football', evidence: 'Person said they enjoy football.'
    }), true);
    assert.equal(await social.learnExplicitMemberFacts([aliases[1]], 'I love football and music.'), 1);
    await social.recordMemberCommunicationSample(aliases, 'yh bt u good 😂');
    await social.recordMemberCommunicationSample(aliases, 'ok 😂');
    await social.recordMemberCommunicationSample(aliases, 'wat u doing');
    assert.equal(await social.recordMemberProfileFact([aliases[0]], {
      category: 'religion', value: 'not stored'
    }), false);
    const context = await social.getMemberSocialContext([aliases[1]]);
    assert.match(context, /Amina/);
    assert.match(context, /football/);
    assert.match(context, /Friends Circle/);
    assert.match(context, /Weekend Plans/);
    assert.match(context, /Tentative communication patterns/);
    assert.match(context, /casual shorthand/);
    assert.doesNotMatch(context, /private message|conversation transcript/i);
    assert.equal((await social.getMemberSocialProfile(['999999999999@s.whatsapp.net'])), null);
  } finally {
    process.chdir(cwd);
    if (databaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = databaseUrl;
    await rm(temp, { recursive: true, force: true });
  }
});


import { buildSocialRecognitionReply, isSocialRecognitionQuery } from '../src/social-intelligence.js';

test('recognises acquaintance questions using verified group history without inventing closeness', () => {
  const context = 'VERIFIED CROSS-CHAT PERSON CONTEXT\nGroups where Abbie has encountered this person: Chat with Friends; Weekend Plans';
  assert.equal(isSocialRecognitionQuery("So we don't know each other"), true);
  assert.equal(
    buildSocialRecognitionReply("So we don't know each other", context),
    'I do recognise you from Chat with Friends and Weekend Plans, but I only know you through our interactions here — not personally beyond that.'
  );
  assert.equal(
    buildSocialRecognitionReply('Do we know each other?', ''),
    'I can’t confidently say we’ve met before. I only know what you’ve shared with me in this chat.'
  );
});

test('clarifies direct claims that Abbie is a named person instead of accepting an unverified identity', () => {
  assert.equal(isSocialRecognitionQuery('U r Dalton'), true);
  assert.equal(
    buildSocialRecognitionReply('U r Dalton', ''),
    'I’m Abbie, the AI assistant behind Spi_tech—not Dalton. You might be thinking of someone else.'
  );
  assert.equal(
    buildSocialRecognitionReply("Waa it's u Dalton Maxwell", ''),
    'I’m Abbie, the AI assistant behind Spi_tech—not Dalton Maxwell. You might be thinking of someone else.'
  );
  assert.equal(buildSocialRecognitionReply('Tell me about Dalton Maxwell', ''), null);
});


test('does not mistake ordinary questions or descriptions for human identity claims', () => {
  assert.equal(isSocialRecognitionQuery('Are you okay?'), false);
  assert.equal(isSocialRecognitionQuery('U r good'), false);
  assert.equal(buildSocialRecognitionReply('Are you okay?', ''), null);
});
