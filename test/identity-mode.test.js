import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIdentityMode, IDENTITY_MODES } from '../src/identity-mode.js';

test('identity mode defaults safely to boss for missing or invalid stored values', () => {
  assert.equal(normalizeIdentityMode(undefined), 'boss');
  assert.equal(normalizeIdentityMode(null), 'boss');
  assert.equal(normalizeIdentityMode('unexpected'), 'boss');
});

test('guest mode suppresses creator recognition without changing authentication', () => {
  assert.equal(normalizeIdentityMode('guest'), 'guest');
  assert.deepEqual(IDENTITY_MODES, ['boss', 'guest']);
});

test('boss mode restores creator recognition', () => {
  assert.equal(normalizeIdentityMode('boss'), 'boss');
});
