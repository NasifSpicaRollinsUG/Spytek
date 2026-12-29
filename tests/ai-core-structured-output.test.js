import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpenAICompatibleRequestBody } from '../src/brain.js';

test('OpenAI-compatible requests enable JSON mode only when requested', () => {
  const payload = { generationConfig: { maxOutputTokens: 900, temperature: 0 } };
  const plain = buildOpenAICompatibleRequestBody({ model: 'llama-3.3-70b-versatile', messages: [], payload });
  assert.equal(plain.response_format, undefined);
  const structured = buildOpenAICompatibleRequestBody({
    model: 'llama-3.3-70b-versatile', messages: [],
    payload: { generationConfig: { ...payload.generationConfig, responseMimeType: 'application/json' } }
  });
  assert.deepEqual(structured.response_format, { type: 'json_object' });
  assert.equal(structured.max_tokens, 900);
});

test('GPT-OSS structured requests retain its token and reasoning settings', () => {
  const body = buildOpenAICompatibleRequestBody({
    model: 'openai/gpt-oss-20b', messages: [],
    payload: { generationConfig: { maxOutputTokens: 1400, responseMimeType: 'application/json' } }
  });
  assert.equal(body.max_completion_tokens, 1400);
  assert.equal(body.reasoning_effort, 'low');
  assert.deepEqual(body.response_format, { type: 'json_object' });
});
