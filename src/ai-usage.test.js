import test from 'node:test';
import assert from 'node:assert/strict';
import { getCurrentAIUsageCategory, withAIUsageCategory } from './ai-usage.js';

test('AI usage category defaults to interactive conversations', () => {
  assert.equal(getCurrentAIUsageCategory(), 'conversation');
});

test('background usage category propagates through asynchronous work', async () => {
  const result = await withAIUsageCategory('background_autonomy', async () => {
    await Promise.resolve();
    return getCurrentAIUsageCategory();
  });
  assert.equal(result, 'background_autonomy');
  assert.equal(getCurrentAIUsageCategory(), 'conversation');
});

test('nested AI usage categories restore the parent category', async () => {
  const values = await withAIUsageCategory('background_checkins', async () => {
    const outer = getCurrentAIUsageCategory();
    const inner = await withAIUsageCategory('background_mine', async () => getCurrentAIUsageCategory());
    return { outer, inner, restored: getCurrentAIUsageCategory() };
  });
  assert.deepEqual(values, {
    outer: 'background_checkins',
    inner: 'background_mine',
    restored: 'background_checkins'
  });
});
