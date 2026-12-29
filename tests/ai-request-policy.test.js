import test from 'node:test';
import assert from 'node:assert/strict';
import { getRetryAfterMs, getRetryDelayMs, isRetryableProviderStatus, shouldRetrySameProvider } from '../src/ai-request-policy.js';

test('recognises transient provider and rate-limit statuses', () => {
  for (const status of [408, 409, 425, 429, 500, 502, 503, 504]) {
    assert.equal(isRetryableProviderStatus(status), true);
  }
  for (const status of [400, 401, 403, 404]) {
    assert.equal(isRetryableProviderStatus(status), false);
  }
});

test('uses Retry-After seconds and rate-limit reset hints', () => {
  assert.equal(getRetryAfterMs({ get: (name) => name === 'retry-after' ? '3' : null }), 3000);
  assert.equal(getRetryAfterMs({ get: (name) => name === 'x-ratelimit-reset-tokens' ? '2.5s' : null }), 2500);
});

test('extracts retry delay from provider error text', () => {
  assert.equal(getRetryAfterMs(null, 'Rate limit reached. Please try again in 6s.'), 6000);
  assert.equal(getRetryAfterMs(null, 'No retry hint available.'), null);
});

test('uses bounded exponential backoff and respects longer provider delays', () => {
  assert.equal(getRetryDelayMs(1), 1000);
  assert.equal(getRetryDelayMs(2), 2000);
  assert.equal(getRetryDelayMs(5), 15000);
  assert.equal(getRetryDelayMs(1, { retryAfterMs: 5000 }), 5000);
  assert.equal(getRetryDelayMs(1, { retryAfterMs: 90000 }), 60000);
});

test('does not retry the same provider after rate-limit rejection', () => {
  assert.equal(shouldRetrySameProvider(429), false);
  assert.equal(shouldRetrySameProvider(503), true);
  assert.equal(shouldRetrySameProvider(400), false);
});


import { isDailyRequestQuotaError, getDailyQuotaCooldownMs } from '../src/ai-request-policy.js';

test('recognises daily request quota exhaustion and honours provider reset hints', () => {
  const details = 'Limit reached for requests per day (RPD). Please try again in 14m24s.';
  assert.equal(isDailyRequestQuotaError(details), true);
  assert.equal(getDailyQuotaCooldownMs(details), 14 * 60 * 1000 + 24 * 1000);
  assert.equal(isDailyRequestQuotaError('Temporary service unavailable'), false);
});

test('uses a bounded fallback cooldown when a daily quota error has no reset hint', () => {
  assert.equal(getDailyQuotaCooldownMs('requests per day limit', 90000), 90000);
  assert.equal(getDailyQuotaCooldownMs('requests per day limit', 0), 30000);
});
