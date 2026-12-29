import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldSearchLiveNews } from '../src/world-news.js';

test('group catch-up wording is not routed to live public news', () => {
  for (const phrase of [
    'What is happening in the group?',
    'Tell me what is happening in the group',
    'What did I miss?',
    'What did I miss in this group?',
    'Can someone catch me up?',
    'Give me a quick recap'
  ]) assert.equal(shouldSearchLiveNews(phrase), false, phrase);
});

test('explicit public news requests still use live news', () => {
  assert.equal(shouldSearchLiveNews('What is happening in Uganda today?'), true);
  assert.equal(shouldSearchLiveNews('Latest Uganda news'), true);
});
