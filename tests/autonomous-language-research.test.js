import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLanguageResearchRequest } from '../src/conversational-learning.js';

test('accepts an isolated unfamiliar phrase with a generic language research query', () => {
  const result = parseLanguageResearchRequest(
    '[[LANGUAGE_RESEARCH: "Kirikitya banange" Luganda meaning conversational use spelling variants natural replies]]',
    'Kirikitya banange 😂'
  );
  assert.deepEqual(result, {
    query: '"Kirikitya banange" Luganda meaning conversational use spelling variants natural replies'
  });
});

test('does not research a query that merely copies the complete private message', () => {
  assert.equal(
    parseLanguageResearchRequest(
      '[[LANGUAGE_RESEARCH: Kirikitya banange 😂]]',
      'Kirikitya banange 😂'
    ),
    null
  );
});

test('rejects language research queries containing private identifiers or contact details', () => {
  for (const query of [
    '[[LANGUAGE_RESEARCH: meaning of phrase from +256700123456 Luganda]]',
    '[[LANGUAGE_RESEARCH: identify secret password phrase]]',
    '[[LANGUAGE_RESEARCH: https://example.com/private-message]]',
    '[[LANGUAGE_RESEARCH: email nasif@example.com slang meaning]]'
  ]) {
    assert.equal(parseLanguageResearchRequest(query, 'What does this mean?'), null, query);
  }
});

test('ignores unrelated model output and malformed language research markers', () => {
  assert.equal(parseLanguageResearchRequest('Hello there', 'Hello there'), null);
  assert.equal(parseLanguageResearchRequest('[[LANGUAGE_RESEARCH: x]]', 'x'), null);
});
