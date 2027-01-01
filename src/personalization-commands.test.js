import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePrivatePersonalizationCommand } from './personalization-commands.js';

test('private !personalization commands accept documented actions', () => {
  assert.equal(parsePrivatePersonalizationCommand('!personalization'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('! personalization show'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('!  PERSONALIZATION   SHOW'), 'show');
  for (const action of ['show', 'clear', 'confirm', 'cancel']) {
    assert.equal(parsePrivatePersonalizationCommand('!personalization ' + action), action);
    assert.equal(parsePrivatePersonalizationCommand('!PERSONALIZATION ' + action.toUpperCase()), action);
  }
});

test('private natural-language personalization aliases remain supported', () => {
  assert.equal(parsePrivatePersonalizationCommand('personalization'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('Personalization show'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('show my personalization'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('what do you remember about me?'), 'show');
  assert.equal(parsePrivatePersonalizationCommand('forget my personalization'), 'clear');
  assert.equal(parsePrivatePersonalizationCommand('confirm personalization clear'), 'confirm');
  assert.equal(parsePrivatePersonalizationCommand('cancel personalization clear'), 'cancel');
});

test('unrelated text is not treated as a personalization command', () => {
  assert.equal(parsePrivatePersonalizationCommand('tell me about personalization'), null);
  assert.equal(parsePrivatePersonalizationCommand('!personalization reset'), null);
  assert.equal(parsePrivatePersonalizationCommand(''), null);
});
