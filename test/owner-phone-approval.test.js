import test from 'node:test';
import assert from 'node:assert/strict';
import { isOwnerPhoneNumberRequest } from '../src/owner-phone-approval.js';

test('detects direct requests for the owner phone number', () => {
  for (const text of [
    'Can I have Spica phone number?',
    'Please share the owner contact number',
    'What is your creator mobile number?',
    'Give me Abbie WhatsApp number'
  ]) assert.equal(isOwnerPhoneNumberRequest(text), true, text);
});

test('does not treat unrelated contact or phone discussion as a number request', () => {
  for (const text of [
    'Can I speak to Spica?',
    'My phone number is 123456',
    'The owner is busy today',
    'Please call me when free',
    ''
  ]) assert.equal(isOwnerPhoneNumberRequest(text), false, text);
});
