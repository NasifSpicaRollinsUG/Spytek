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

test('group response path uses local social judgment but preserves model fallback for nuanced replies', async () => {
  const brain = await readFile(new URL('../src/brain.js', import.meta.url), 'utf8');
  const groupThink = brain.slice(brain.indexOf('export async function think('));
  assert.match(groupThink, /const groupHumanResponse = createHumanResponse\(/);
  assert.match(groupThink, /responseMeta = await askAIProviders\(/);
});
