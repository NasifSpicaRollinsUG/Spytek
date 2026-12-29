import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSelfResearchAnswer, shouldSelfResearch } from '../src/self-research.js';

test('ordinary greetings stay on the conversational path', () => {
  assert.equal(shouldSelfResearch('Hey Abbie, how are you?'), false);
  assert.equal(shouldSelfResearch('Good morning!'), false);
});
test('fresh factual questions enter self-research before provider generation', () => {
  assert.equal(shouldSelfResearch('What is the latest version of Node.js?'), true);
  assert.equal(shouldSelfResearch('Who is the current president of Uganda?'), true);
});
test('creative and personal chat requests do not trigger web research', () => {
  assert.equal(shouldSelfResearch('How do you feel about that?'), false);
  assert.equal(shouldSelfResearch('Can you help me write a birthday message?'), false);
});
test('relevant answer sentences from two independent sources are selected', () => {
  const answer = buildSelfResearchAnswer('What is the latest stable version of Node.js?', { sources: [
    { url: 'https://nodejs.org/releases', pageText: 'Node.js 24 is the current release line. The Node.js project publishes regular security updates.' },
    { url: 'https://example.org/node-guide', pageText: 'The latest stable Node.js version is 24. Node.js releases include long-term support lines.' }
  ]});
  assert.ok(answer);
  assert.match(answer, /Node.js 24/);
  assert.equal(/independent sources/i.test(answer), false);
  assert.equal(answer.includes('http://') || answer.includes('https://'), false);
});
test('unrelated keyword overlap is rejected rather than presented as an answer', () => {
  const answer = buildSelfResearchAnswer('What is the latest stable version of Node.js?', { sources: [
    { url: 'https://example.com/vue', pageText: 'Vue.js uses node-ipc as a dependency. The package was also briefly present in Unity Hub.' },
    { url: 'https://example.org/editor', pageText: 'Node.js runs on the V8 JavaScript engine. Visual Studio Code is built on Electron.' }
  ]});
  assert.equal(answer, null);
});
test('evidence from only one domain is insufficient', () => {
  const answer = buildSelfResearchAnswer('What is the latest stable version of Node.js?', { sources: [
    { url: 'https://nodejs.org/one', pageText: 'Node.js 24 is the current stable release.' },
    { url: 'https://nodejs.org/two', pageText: 'The latest Node.js version is 24.' }
  ]});
  assert.equal(answer, null);
});
test('insufficient evidence is not presented as a self-researched answer', () => {
  const answer = buildSelfResearchAnswer('What is the latest version of Node.js?', { sources: [{ url: 'https://nodejs.org/en', snippet: 'The latest version of Node.js is available.' }] });
  assert.equal(answer, null);
});