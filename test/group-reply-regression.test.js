import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('group response path does not call the removed playful flirt helper', async () => {
  const brain = await readFile(new URL('../src/brain.js', import.meta.url), 'utf8');
  assert.doesNotMatch(
    brain,
    /\bplayfulFlirtReply\s*\(/,
    'an undefined local helper must not abort group response generation'
  );
});

test('group response path uses the provider reasoning pipeline and parses its response envelope', async () => {
  const brain = await readFile(new URL('../src/brain.js', import.meta.url), 'utf8');
  const groupThink = brain.slice(brain.indexOf('export async function think('));
  assert.match(groupThink, /responseMeta = await askAIProviders\(/);
  assert.match(groupThink, /parseHumanMirrorResponse\(responseMeta\?\.text \|\| null\)/);
});
