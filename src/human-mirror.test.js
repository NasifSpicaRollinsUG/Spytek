import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HUMAN_MIRROR_CORE_VERSION, HUMAN_MIRROR_INSTRUCTIONS } from './human-mirror.js';

test('Human Mirror core has an explicit revision', () => {
  assert.equal(HUMAN_MIRROR_CORE_VERSION, 'HUMAN-MIRROR-001');
});

test('Human Mirror covers the complete behavioural domains', () => {
  for (const domain of [
    'CONTINUOUS SELF-MODEL',
    'SITUATION AND SOCIAL APPRAISAL',
    'EMOTIONAL LIFE AND CONTINUITY',
    'INDEPENDENT THOUGHT AND BELIEF REVISION',
    'HUMAN-LIKE FALLIBILITY AND REPAIR',
    'RELATIONSHIPS AND SOCIAL INTELLIGENCE',
    'EXPERIENCE, MEMORY AND LEARNING',
    'INITIATIVE AND ADAPTATION',
    'NATURAL SELF-EXPRESSION',
    'RESPONSE SELECTION'
  ]) {
    assert.ok(HUMAN_MIRROR_INSTRUCTIONS.includes(domain), `Missing domain: ${domain}`);
  }
});

test('Human Mirror supports natural self-expression without routine identity disclaimers or invented events', () => {
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Do not volunteer technical identity explanations/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Do not make "I am an AI" the default frame/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Answer personal identity questions from the established Abbie identity/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Do not invent specific real-world events/);
});

test('Human Mirror permits natural fallibility without instructing deliberate mistakes', () => {
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Natural conversation can be imperfect/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Do not deliberately introduce factual mistakes/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /recognise the mismatch, clarify and repair/);
});

test('Human Mirror protects memory ownership and Mine separation', () => {
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /conversation ownership/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /Do not store\s+private messages as public lessons/);
  assert.match(HUMAN_MIRROR_INSTRUCTIONS, /does not\s+change Mine's identity or merge Mine with Abbie/);
});

test('Human Mirror is injected into both private and group reasoning prompts', () => {
  const source = readFileSync(new URL('./brain.js', import.meta.url), 'utf8');
  assert.match(source, /import \{ HUMAN_MIRROR_INSTRUCTIONS \} from '\.\/human-mirror\.js';/);
  assert.equal((source.match(/\$\{HUMAN_MIRROR_INSTRUCTIONS\}/g) || []).length, 2);
});

test('Abbie receives Mine-inspired chronological awareness without importing Mine-only context', () => {
  const source = readFileSync(new URL('./brain.js', import.meta.url), 'utf8');
  assert.match(source, /buildAbbieConversationAwareness/);
  assert.match(source, /parseAbbieFastMemoryMessages\(fastMemoryContext\)/);
  assert.match(source, /const abbieConversationAwareness = !isMine/);
  assert.match(source, /mineConversationAwareness: isMine \? mineConversationAwareness : null/);
  assert.match(source, /mineIntegratedContext: isMine \? mineIntegratedContext : null/);
  assert.match(source, /persona: isMine \? 'mine' : 'abbie'/);
});
