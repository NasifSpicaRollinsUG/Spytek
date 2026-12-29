import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMineOwnerSignal } from '../src/mine-owner-alerts.js';

test('detects direct expressions that she misses the owner', () => {
  assert.equal(classifyMineOwnerSignal('I miss you so much').type, 'misses_you');
  assert.equal(classifyMineOwnerSignal('I have been thinking about Spica').type, 'misses_you');
});

test('detects wanting to see or meet the owner', () => {
  assert.equal(classifyMineOwnerSignal('I would really love to see you').type, 'wants_to_see_you');
  assert.equal(classifyMineOwnerSignal('When can I meet him?').type, 'wants_to_see_you');
});

test('detects wanting to talk or hear his voice', () => {
  assert.equal(classifyMineOwnerSignal('I want to hear your voice').type, 'wants_to_talk');
  assert.equal(classifyMineOwnerSignal('Please tell Spica to call me').type, 'wants_to_talk');
});

test('does not alert for ordinary conversation or empty text', () => {
  assert.equal(classifyMineOwnerSignal('How was your day?'), null);
  assert.equal(classifyMineOwnerSignal('I want to talk about school'), null);
  assert.equal(classifyMineOwnerSignal(''), null);
});
