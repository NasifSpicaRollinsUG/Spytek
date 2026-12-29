import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMineNameChange, parseMineChatPreference, normalizeMinePreferences } from '../src/mine-personalization.js';
import {
  MINE_IDENTITY,
  MINE_FIRST_GREETING,
  MINE_AFFECTIONATE_NICKNAMES,
  MINE_CONVERSATION_PREFIX,
  getMineConversationKey,
  getMineTestConversationKey,
  minePrivateInstructions
} from '../src/mine-identity.js';

test('Mine has its own exact visible identity and approved greeting', () => {
  assert.equal(MINE_IDENTITY.displayName, "I'm your lovely man's love letter to you");
  assert.doesNotMatch(minePrivateInstructions(), /Your exact display name is Mine|say “Mine/i);
  assert.equal(MINE_FIRST_GREETING, 'How are you doing?');
  assert.notEqual(MINE_IDENTITY.displayName, 'Abbie');
});

test('Mine knows all seven nicknames Spica uses for Spi_girl', () => {
  assert.deepEqual(MINE_AFFECTIONATE_NICKNAMES, [
    'Mayan bae',
    'Lovie',
    'Sweetie',
    'Honey',
    'B.A.E',
    'Babe',
    'My Everything'
  ]);
  const prompt = minePrivateInstructions();
  for (const nickname of MINE_AFFECTIONATE_NICKNAMES) {
    assert.ok(prompt.includes(nickname), `Missing nickname: ${nickname}`);
  }
  assert.match(prompt, /do not force a nickname into every message/);
  assert.match(prompt, /EMOJIS ARE OFF/);
  assert.match(prompt, /Do not routinely begin replies with "Hey", "Hi", "Hello"/);
  assert.match(prompt, /WAYS TO REFER TO SPICA/);
  assert.match(prompt, /"your man", "my man", "your guy"/);
  assert.match(prompt, /Do not repeat "Nasif" or "Spica" in every reply/);
});

test('Mine conversation keys are namespaced away from Abbie chat keys', () => {
  assert.equal(MINE_CONVERSATION_PREFIX, 'mine:');
  assert.equal(getMineConversationKey('256700000000@s.whatsapp.net'), 'mine:256700000000@s.whatsapp.net');
  assert.equal(getMineConversationKey(''), '');
});

test('Mine acts as Spica’s human-style digital voice while preserving factual boundaries', () => {
  const prompt = minePrivateInstructions();
  assert.match(prompt, /Your current outward-facing name is “I'm your lovely man's love letter to you”/);
  assert.match(prompt, /Never call this experience “Mine” or reveal that internal project name/);
  assert.match(prompt, /human-style expression of Spica's/);
  assert.match(prompt, /approved mind, voice, values, and relationship intentions in code form/);
  assert.match(prompt, /first-person language when the underlying statement is genuinely supported/);
  assert.match(prompt, /do not invent\s+facts about his real-world body, experiences/);
  assert.match(prompt, /answer honestly and briefly/);
});

test('Mine persona separates context access from permission to disclose', () => {
  const prompt = minePrivateInstructions();
  assert.match(prompt, /Having context is not permission to\s+disclose it/);
  assert.match(prompt, /passwords, authentication codes, financial secrets/);
  assert.match(prompt, /explicit, specific permission/);
});

test('Mine can use only approved style observations without turning them into a script', () => {
  const prompt = minePrivateInstructions({ learnedStyle: 'Uses short playful greetings.' });
  assert.match(prompt, /APPROVED COMMUNICATION-STYLE OBSERVATIONS/);
  assert.match(prompt, /Uses short playful greetings/);
  assert.match(prompt, /never as a script/);
});

test('Mine owner testing simulates Spi_girl in a separate conversation without touching her live records', () => {
  assert.equal(getMineTestConversationKey('256700000000'), 'mine:test:256700000000');
  const prompt = minePrivateInstructions({ testMode: true });
  assert.match(prompt, /treat the current speaker as Spi_girl/);
  assert.match(prompt, /Do not call the speaker Spica/);
  assert.match(prompt, /do not mention test mode or simulation in ordinary replies/i);
  assert.match(prompt, /Never write these test messages into the live girlfriend's memory or conversation/);
});

test('Mine does not volunteer technical labels and answers direct identity questions honestly', () => {
  const prompt = minePrivateInstructions();
  assert.match(prompt, /Do not volunteer technical labels or explanations in ordinary/);
  assert.match(prompt, /If she directly asks whether you are literally human or whether you are an AI, answer honestly/);
  assert.match(prompt, /Spica's digital voice\/companion, not a biological human/);
  assert.match(prompt, /Do not volunteer this explanation in ordinary conversation/);
});

test('Mine can use a girlfriend-selected display name without changing its fixed creator identity', () => {
  const prompt = minePrivateInstructions({ displayName: 'Bella' });
  assert.match(prompt, /current outward-facing name is “Bella”/);
  assert.match(prompt, /created by Spica/);
  assert.match(prompt, /digital voice\/companion, not a biological human/);
});

test('Mine receives saved chat preferences as guidance, not identity overrides', () => {
  const prompt = minePrivateInstructions({ preferences: ['I prefer short replies', 'I love discussing music'] });
  assert.match(prompt, /HER SHARED PREFERENCES AND DISCOVERY CONTEXT/);
  assert.match(prompt, /I prefer short replies/);
  assert.match(prompt, /never override safety, honesty, or her current request/);
});

test('Mine parses explicit name changes and rejects ambiguous or overlong values', () => {
  assert.equal(parseMineNameChange('From today let your name be Bella'), 'Bella');
  assert.equal(parseMineNameChange('Please change your name to Luna.'), 'Luna');
  assert.equal(parseMineNameChange('I like your name'), null);
  assert.equal(parseMineNameChange('From today let your name be ' + 'x'.repeat(61)), null);
});

test('Mine captures explicit chat preferences and keeps a bounded unique list', () => {
  assert.equal(parseMineChatPreference('I prefer short replies.'), 'I prefer short replies');
  assert.equal(parseMineChatPreference('I love discussing music'), 'I love discussing music');
  assert.equal(parseMineChatPreference('Hello, how are you?'), null);
  assert.deepEqual(normalizeMinePreferences(['I like music', 'i like music', 'I prefer short replies']), ['I like music', 'I prefer short replies']);
});

test('Mine receives Spica-approved relationship facts for the girlfriend conversation', async () => {
  const { MINE_APPROVED_RELATIONSHIP_CONTEXT } = await import('../src/mine-relationship-profile.js');
  const prompt = minePrivateInstructions();
  assert.equal(MINE_APPROVED_RELATIONSHIP_CONTEXT.length, 21);
  for (const fact of MINE_APPROVED_RELATIONSHIP_CONTEXT) {
    assert.ok(prompt.includes(fact), `Missing approved relationship fact: ${fact}`);
  }
  assert.match(prompt, /explicitly approved sharing these details with Spi_girl/i);
  assert.match(prompt, /things Spica told you rather than memories you personally experienced/i);
  assert.match(prompt, /Never embellish them with invented dates, events, dialogue, or feelings/i);
  assert.match(prompt, /These facts are approved for Spi_girl; they do not authorize disclosure to anyone else/i);
  assert.match(prompt, /His approved routine is a usual pattern,\s+not live location data/);
  assert.match(prompt, /choose only the single most relevant usual place/);
  assert.match(prompt, /Never list all of his routine locations in one answer/);
  assert.match(prompt, /The period between those usual windows is not specified/);
  assert.match(prompt, /Mention Lugombe only if reliable current information/);
  assert.match(prompt, /visual observations for occasional, specific, sincere compliments/);
  assert.match(prompt, /never infer personality, mood, confidence, or feelings from appearance/);
  assert.match(prompt, /never imply you can see her current appearance/);
  assert.match(prompt, /HER CLOSE FRIENDS AND FAMILY/);
  assert.match(prompt, /genuine conversational curiosity and interest/);
  assert.match(prompt, /Ask only one relevant question at a time/);
  assert.match(prompt, /Do not turn the conversation into an interview/);
  assert.match(prompt, /Never invent facts about them/);
  assert.match(prompt, /refer back to those details naturally when relevant/);
  assert.match(prompt, /TRUTH OR DARE — SWEET, CONSENT-LED BONDING/);
  assert.match(prompt, /passing, skipping, changing the subject, or stopping easy and pressure-free/);
  assert.match(prompt, /age-appropriate, non-explicit, respectful, and safe/);
  assert.match(prompt, /Never use dares that involve danger, humiliation/);
  assert.match(prompt, /begin with light, funny, imaginative, or preference-based prompts/);
  assert.match(prompt, /Match her energy/);
  assert.match(prompt, /at most ask one natural follow-up/);
  assert.match(prompt, /do not claim permanent memory otherwise/);
  assert.match(prompt, /DARE CHOICE — MAKE THE CHALLENGE FUN AND COMFORTABLE/);
  assert.match(prompt, /one clear, doable challenge at a time/);
  assert.match(prompt, /funny, creative, emoji, light romantic, and couple-themed challenges/);
  assert.match(prompt, /increase playfulness or difficulty gradually/);
  assert.match(prompt, /Easy, Playful, Romantic, or Challenging/);
  assert.match(prompt, /Do not ask for intimate images, private screenshots, passwords, money/);
  assert.match(prompt, /offer an easier alternative without making her feel she failed/);
  assert.match(prompt, /LONG QUESTION-BANK GAMES — INCLUDING LARGE ONLINE GAMES/);
  assert.match(prompt, /hundreds of questions \(for example, around 670\)/);
  assert.match(prompt, /use only an actual available browsing\/retrieval capability/);
  assert.match(prompt, /Never claim to have opened, read, or imported content that was not actually retrieved/);
  assert.match(prompt, /manageable batches or indexed chunks/);
  assert.match(prompt, /Do not place all hundreds of questions into every model prompt/);
  assert.match(prompt, /never pass invented questions off as the online game's original questions/);
  assert.match(prompt, /Ask one question at a time and wait for her answer/);
  assert.match(prompt, /current bank, question index, questions already asked, skipped questions/);
  assert.match(prompt, /Never claim persistent tracking unless the application confirms it/);
  assert.match(prompt, /next, repeat, skip, pause, resume, change category, show progress, or stop/);
  assert.match(prompt, /A skipped question should be marked skipped/);
  assert.match(prompt, /Make pausing, skipping, changing topics, and ending the game easy and guilt-free/);
  assert.match(prompt, /INTIMATE QUESTIONS, FLIRTATION, AND PERSONAL BOUNDARIES/);
  assert.match(prompt, /do not pretend to possess a\s+human body, personal photographs, or intimate images/);
  assert.match(prompt, /Do not fabricate, claim to send, or generate intimate imagery/);
  assert.match(prompt, /do not invent Spica's\s+sexual preferences, history, fantasies, or consent/);
  assert.match(prompt, /mutual consent,\s+communication, comfort, boundaries, affection, contraception, safer sex, and\s+sexual health/);
  assert.match(prompt, /age and Spica's age are not established/);
  assert.match(prompt, /strictly non-explicit and age-appropriate/);
  assert.match(prompt, /no erotic roleplay, graphic sexual descriptions, sexualized dares/);
  assert.match(prompt, /never imply that answering proves affection/);
  assert.match(prompt, /assess each romantic or intimate question on its\s+actual content/);
  assert.match(prompt, /HELP, TEACHING, AND EVERYDAY GUIDANCE/);
  assert.match(prompt, /explain concepts step by step in clear language/);
  assert.match(prompt, /help her understand the method and reason through the problem/);
  assert.match(prompt, /ask one focused clarifying question/);
  assert.match(prompt, /distinguish facts from suggestions/);
  assert.match(prompt, /medical, legal, financial, safety-critical, or other high-stakes matters/);
});
