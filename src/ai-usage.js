import { AsyncLocalStorage } from 'node:async_hooks';
import { reserveAIUsageRequest, recordAIUsageOutcome } from './store.js';

const usageContext = new AsyncLocalStorage();
const DEFAULT_BACKGROUND_DAILY_BUDGET = 20;

export function withAIUsageCategory(category, operation) {
  const value = String(category || 'conversation').trim().slice(0, 40) || 'conversation';
  return usageContext.run({ category: value }, operation);
}

export function getCurrentAIUsageCategory() {
  return usageContext.getStore()?.category || 'conversation';
}

export async function reserveAIProviderRequest(provider, promptCharacters = 0) {
  const category = getCurrentAIUsageCategory();
  const dayKey = new Date().toISOString().slice(0, 10);
  const dailyLimit = Math.max(1, Math.min(10000,
    Number(process.env.AI_BACKGROUND_DAILY_REQUEST_BUDGET) || DEFAULT_BACKGROUND_DAILY_BUDGET));
  try {
    const result = await reserveAIUsageRequest({
      dayKey, category, provider, dailyLimit
    });
    if (!result.allowed) {
      console.warn('Spi_tech AI background budget exhausted; skipped provider request.', {
        category, provider, day: dayKey, limit: dailyLimit
      });
    }
    return result.allowed;
  } catch (error) {
    // Never block a real incoming conversation because accounting storage is
    // temporarily unavailable. Background work fails closed to protect quota.
    if (category.startsWith('background')) {
      console.error('Spi_tech AI usage reservation unavailable; background request skipped:', error.message);
      return false;
    }
    console.warn('Spi_tech AI usage reservation unavailable; allowing conversational request:', error.message);
    return true;
  }
}

export async function recordAIProviderOutcome(provider, success, promptCharacters = 0, usage = {}) {
  const category = getCurrentAIUsageCategory();
  const dayKey = new Date().toISOString().slice(0, 10);
  try {
    await recordAIUsageOutcome({
      dayKey, category, provider, success: success === true, promptCharacters,
      promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, totalTokens: usage.totalTokens
    });
  } catch (error) {
    console.warn('Spi_tech AI usage outcome could not be persisted:', error.message);
  }
}
