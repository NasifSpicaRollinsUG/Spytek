import test from 'node:test';
import assert from 'node:assert/strict';
import { getCommandGuide } from '../src/command-guide.js';

test('default guide explains how to find topics', () => {
  const pages = getCommandGuide();
  assert.equal(pages.length, 7);
  assert.ok(pages.some((page) => page.includes('!guide groups')));
  assert.ok(pages.some((page) => page.includes('!guide moderation')));
});

test('each guide topic returns its own useful section', () => {
  for (const topic of ['groups', 'moderation', 'owner', 'learning', 'vault', 'phone']) {
    const pages = getCommandGuide(topic);
    assert.equal(pages.length, 1, topic);
    assert.ok(pages[0].length > 100, topic);
    assert.match(pages[0], /!/);
  }
});

test('all returns every section and custom prefixes are applied', () => {
  const pages = getCommandGuide('all', '#');
  assert.equal(pages.length, 7);
  assert.ok(pages.every((page) => !page.includes('!')));
  assert.ok(pages.some((page) => page.includes('#guide') === false));
  assert.match(getCommandGuide('groups', '#')[0], /#help/);
});

test('unknown topics return a usage hint', () => {
  assert.match(getCommandGuide('not-a-topic')[0], /Unknown guide topic/);
});
