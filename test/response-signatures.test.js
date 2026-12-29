import test from 'node:test';
import assert from 'node:assert/strict';
import { appendResponseSignature } from '../src/response-signatures.js';

test('Groq signature is on an independent final line', () => {
  assert.equal(appendResponseSignature('Hello there', 'groq', true), 'Hello there\n..');
});

test('Gemini signature is on an independent final line', () => {
  assert.equal(appendResponseSignature('Hello there', 'gemini', true), 'Hello there\n...');
});

test('self-research-assisted signature is on an independent final line', () => {
  assert.equal(appendResponseSignature('Hello there', 'selfResearch', true), 'Hello there\n....');
});

test('disabled signatures preserve the exact response text', () => {
  assert.equal(appendResponseSignature('Hello there  ', 'groq', false), 'Hello there  ');
});

test('unknown providers do not receive a misleading signature', () => {
  assert.equal(appendResponseSignature('Hello there', 'openrouter', true), 'Hello there');
});

test('empty responses remain empty', () => {
  assert.equal(appendResponseSignature('', 'groq', true), '');
});
